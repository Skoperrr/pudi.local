import { useEffect, useState, type FormEvent } from "react";
import { confirmedAvailability, money, type Category, type Purpose } from "./types";
import TownPicker from "./TownPicker";
import { SOUTH_AFRICAN_TOWNS, type Town } from "./towns";
import "./sellerPanel.css";

type ListingInput = {
  title: string; description?: string; category: Category; breed: string; age_months: number;
  quantity: number; price_cents: number; town: string; purpose: Purpose[]; image_url: string | null;
};
type SellerListing = Omit<ListingInput, "age_months"> & { age_months: number | null; id: string; status: string; availability_confirmed_at: string | null };
type Page = { listings: SellerListing[]; next_offset: number | null };
type Options = { towns: string[]; photo_hosts: string[] };
const purposes: Purpose[] = ["breeding", "slaughter", "ceremonial", "lobola"];

async function sellerRequest<T>(path: string, method = "GET", payload?: ListingInput): Promise<T> {
  const response = await fetch("/api/seller/" + path, {
    method, credentials: "same-origin", headers: { Accept: "application/json", ...(payload ? { "Content-Type": "application/json" } : {}) },
    body: payload && JSON.stringify(payload),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(response.status === 401 ? "Sign in again to manage your listings." :
      typeof error?.detail === "string" ? error.detail : response.status === 422 ?
        "Check the listing details and approved photo link." : "The listing service is unavailable. Try again.");
  }
  return response.json();
}

export default function SellerPanel({ onChanged }: { onChanged: () => void }) {
  const [options, setOptions] = useState<Options>();
  const [listings, setListings] = useState<SellerListing[]>([]);
  const [editing, setEditing] = useState<SellerListing | null>(null);
  const [pickup, setPickup] = useState<Town>();
  const [province, setProvince] = useState("");
  const [formVersion, setFormVersion] = useState(0);
  const [loadVersion, setLoadVersion] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let current = true;
    setError("");
    Promise.all([sellerRequest<Options>("options"), sellerRequest<Page>("listings")]).then(([opts, data]) => {
      if (current) { setOptions(opts); setListings(data.listings); setNextOffset(data.next_offset); }
    }).catch(err => current && setError(err.message));
    return () => { current = false; };
  }, [loadVersion]);
  async function change(path: string, method: string, message: string, payload?: ListingInput) {
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await sellerRequest<SellerListing>(path, method, payload);
      setListings(items => [saved, ...items.filter(item => item.id !== saved.id)]); setNotice(message);
      if (payload) resetForm();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The listing could not be changed.");
    } finally { setBusy(false); }
  }
  function resetForm(listing: SellerListing | null = null) {
    setEditing(listing);
    const town = listing ? SOUTH_AFRICAN_TOWNS.find((town) => town.label === listing.town) : undefined;
    setProvince(town?.province ?? "");
    setPickup(town);
    setFormVersion(v => v + 1);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) || "").trim();
    const purpose = data.getAll("purpose") as Purpose[];
    const price = value("price");
    if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(price) || Number(price.replace(",", ".")) <= 0 || !purpose.length) {
      setError("Enter a price in rand and choose at least one purpose."); return;
    }
    if (!pickup || !options?.towns.includes(pickup.label)) {
      setError("Choose a supported pickup town."); return;
    }
    const payload: ListingInput = { title: value("title"), description: value("description"), category: value("category") as Category,
      breed: value("breed"), age_months: Number(value("age")), quantity: Number(value("quantity")), price_cents: Math.round(Number(price.replace(",", ".")) * 100),
      town: pickup.label, purpose, image_url: value("image_url") || null };
    await change(editing ? "listings/" + editing.id : "listings", editing ? "PUT" : "POST", editing ? "Listing updated." : "Listing published.", payload);
  }
  return <details className="seller-panel" id="seller-listings">
    <summary>Manage your livestock listings</summary>
    <p>Buyers see the town or pickup area, not your farm address.</p>
    {error && <p role="alert" className="error-notice">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!options && (error ? <button type="button" className="small-button" onClick={() => setLoadVersion(v => v + 1)}>Try again</button> : <p role="status">Loading seller tools…</p>)}
    {options && <>
      {listings.length > 0 && <ul className="seller-stock" aria-label="Your listings">{listings.map(l => <li key={l.id}>
        <div><strong>{l.title}</strong><p>{money(l.price_cents)} per animal · {l.quantity} · {l.status}</p><p>{confirmedAvailability(l.availability_confirmed_at)}</p></div>
        {l.status === "active" && <div className="seller-actions">
          <button type="button" disabled={busy} className="small-button" onClick={() => resetForm(l)}>Edit</button>
          <button type="button" disabled={busy} className="small-button" onClick={() => void change("listings/" + l.id + "/reconfirm", "POST", "Availability confirmed.")}>Still available</button>
          <button type="button" disabled={busy} className="small-button" onClick={() => {
            if (window.confirm("Mark this listing sold? It will be removed from public search.")) void change("listings/" + l.id + "/sold", "POST", "Listing marked sold.");
          }}>Mark sold</button>
        </div>}
      </li>)}</ul>}
      {nextOffset !== null && <button type="button" className="small-button" disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try {
          const page = await sellerRequest<Page>("listings?offset=" + nextOffset);
          setListings(items => [...new Map([...items, ...page.listings].map(item => [item.id, item])).values()]);
          setNextOffset(page.next_offset);
        } catch (err) { setError(err instanceof Error ? err.message : "Could not load more listings."); }
        finally { setBusy(false); }
      }}>Load more of your listings</button>}
      <h3>{editing ? "Edit listing" : "Post livestock"}</h3>
      <form key={formVersion} onSubmit={save}>
        <fieldset disabled={busy} className="seller-fields">
          <label>Listing title<input name="title" required maxLength={120} defaultValue={editing?.title} /></label>
          <label>Animal<select name="category" defaultValue={editing?.category ?? "goats"}><option value="goats">Goats / pudi</option><option value="cattle">Cattle</option><option value="sheep">Sheep</option></select></label>
          <label>Breed<input name="breed" required maxLength={100} defaultValue={editing?.breed} /></label>
          <label>Age (months)<input type="number" name="age" required min="0" max="480" defaultValue={editing?.age_months ?? undefined} /></label>
          <label>Quantity<input type="number" name="quantity" required min="1" max="10000" defaultValue={editing?.quantity ?? 1} /></label>
          <label>Price per animal (R)<input name="price" inputMode="decimal" required defaultValue={editing ? (editing.price_cents / 100).toFixed(2) : undefined} /></label>
          <div className="seller-wide">
            <TownPicker label="Pickup town or city" province={province} area={pickup}
              onProvinceChange={(next) => { setProvince(next); setPickup(undefined); }} onSelect={setPickup} />
          </div>
          {options.photo_hosts.length > 0 && <label>Direct photo link (optional)<input name="image_url" type="url" placeholder="https://…" defaultValue={editing?.image_url ?? ""} /><small>Approved hosts: {options.photo_hosts.join(", ")}</small></label>}
          <label className="seller-wide">Private notes (optional)<textarea name="description" rows={3} maxLength={800} defaultValue={editing?.description} /></label>
          <fieldset className="seller-wide seller-purpose"><legend>Purpose</legend>{purposes.map(p => <label key={p}><input type="checkbox" name="purpose" value={p} defaultChecked={editing?.purpose.includes(p)} /> {p}</label>)}</fieldset>
          <div className="seller-actions seller-wide"><button type="submit" className="primary-button">{busy ? "Saving…" : editing ? "Save listing" : "Publish listing"}</button>
            {editing && <button type="button" className="small-button" onClick={() => resetForm()}>Cancel edit</button>}</div>
        </fieldset>
      </form>
    </>}
  </details>;
}
