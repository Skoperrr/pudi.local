import { lazy, Suspense, useEffect, useRef, useState } from "react";
import DemoChat from "./DemoChat";
import { DEMO_ORIGIN } from "./demoListings";
const DemoMap = lazy(() => import("./DemoMap"));
import { useNearbyListings } from "./useNearbyListings";
import LivestockMap from "./LivestockMap";
import { LivestockCard } from "./LivestockCard";
import LivestockCardSkeleton from "./LivestockCardSkeleton";
import ChatPanel from "./ChatPanel";
import { money, type Category, type Purpose, type ListingFeature, type SearchParams } from "./types";

const categories: { value: Category; label: string; tagline: string; image: string }[] = [
  { value: "cattle", label: "Cattle", tagline: "Build your herd", image: "/demo/cattle.png" },
  { value: "sheep", label: "Sheep", tagline: "Grow your flock", image: "/demo/sheep.png" },
  { value: "goats", label: "Goats", tagline: "Find your pudi", image: "/demo/goats.png" },
];

export default function App() {
  const [demo, setDemo] = useState(() => new URLSearchParams(window.location.search).get("mode") !== "live");
  function changeMode() {
    const next = !demo;
    const url = new URL(window.location.href);
    url.searchParams.set("mode", next ? "demo" : "live");
    window.history.replaceState(null, "", url);
    setSelected(null);
    setDemo(next);
  }
  function resetDemo() {
    setParams({ ...DEMO_ORIGIN, radiusKm: 50, verifiedOnly: false });
    setCoords({ longitude: String(DEMO_ORIGIN.longitude), latitude: String(DEMO_ORIGIN.latitude) });
    setCoordinateError("");
    setSelected(null);
  }
  const [params, setParams] = useState<SearchParams>({ longitude: 29.4689, latitude: -23.9045, radiusKm: 50, verifiedOnly: false });
  const [coords, setCoords] = useState({ longitude: "29.4689", latitude: "-23.9045" });
  const [coordinateError, setCoordinateError] = useState("");
  const [selected, setSelected] = useState<ListingFeature | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const { data, loading, error, retry, loadMore } = useNearbyListings(params, demo);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const changed = () => setOnline(navigator.onLine);
    window.addEventListener("online", changed);
    window.addEventListener("offline", changed);
    return () => { window.removeEventListener("online", changed); window.removeEventListener("offline", changed); };
  }, []);
  useEffect(() => {
    if (!selected) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { dialog.current?.close(); previous?.focus(); };
  }, [selected]);

  const input = "control-input";
  const listingCount = data?.features.length ?? 0;
  return (
    <div className="site-shell">
      <header className="site-header">
        <a href="#top" className="brand" aria-label="pudi local home">pudi<span>.</span><small>LOCAL</small></a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#marketplace">Marketplace</a>
          <a href="#how-it-works">How it works</a>
          <a href="#marketplace">Browse local stock</a>
        </nav>
        <button onClick={changeMode} className="mode-button">{demo ? "Demo mode" : "Live mode"}<span aria-hidden="true">⌄</span></button>
      </header>

      <main id="top">
        <section className="hero-section">
          <div className="hero-copy">
            <p className="eyebrow green-eyebrow">Rooted in community. Built for local trade.</p>
            <h1>Good stock.<br /><em>Closer to home.</em></h1>
            <p className="hero-intro">Cattle, sheep and pudi from farmers around you. Find your next herd, one local connection at a time.</p>
            <div className="hero-search" aria-label="Demo search area">
              <span className="pin-icon" aria-hidden="true">⌖</span>
              <div className="location-copy"><strong>Polokwane, Limpopo</strong><small>Search up to {params.radiusKm} km from your area</small></div>
              <button className="primary-button" onClick={() => document.getElementById("marketplace")?.scrollIntoView({ behavior: "smooth" })}><span aria-hidden="true">⌕</span> Find livestock</button>
            </div>
            <p className="hero-hint"><span aria-hidden="true">⌖</span> Local first. Explore sample listings from Limpopo.</p>
          </div>
          <div className="hero-art-wrap">
            <img className="hero-art" src="/demo/local-livestock-hero.png" alt="Illustration of local farmers, livestock and small farms in a South African landscape" />
            <div className="hero-caption"><span aria-hidden="true">♧</span> A shorter journey. A better connection.</div>
          </div>
        </section>

        <section className="demo-notice" aria-label="Demo mode notice">
          <span className="notice-mark" aria-hidden="true">i</span>
          <p><strong>{demo ? "You’re exploring a demo" : "Live backend mode"}</strong><span>{demo ? "All listings, sellers and locations are fictional sample data. No animals are for sale and nothing is saved to Supabase." : "This mode uses the original FastAPI backend. Supabase alone does not configure live listings or messaging."}</span></p>
          {demo && <button onClick={resetDemo} className="text-button">Reset demo</button>}
        </section>

        {!online && <p role="status" className="offline-notice">{demo ? "You’re offline. Sample filters and practice chat still work; map tiles need a connection." : "You’re offline. Reconnect to search live listings and send messages."}</p>}

        <section className="category-section" aria-labelledby="category-heading">
          <div className="section-kicker"><h2 id="category-heading">What are you looking for?</h2><span>Cattle, sheep and goats</span></div>
          <div className="category-grid">
            {categories.map((category) => <button key={category.value} className={`category-card ${params.category === category.value ? "category-active" : ""}`} onClick={() => { setParams((p) => ({ ...p, category: p.category === category.value ? undefined : category.value })); document.getElementById("marketplace")?.scrollIntoView({ behavior: "smooth" }); }} aria-pressed={params.category === category.value}>
              <img src={category.image} alt="" />
              <span><strong>{category.label}</strong><small>{category.tagline}</small></span>
            </button>)}
          </div>
        </section>

        <section id="marketplace" className="marketplace-section" aria-labelledby="marketplace-heading">
          <div className="section-heading-row">
            <div><p className="eyebrow rust-eyebrow">Around Polokwane</p><h2 id="marketplace-heading">Fresh finds, familiar places.</h2></div>
            <a href="#marketplace" className="underlined-link">Explore the marketplace <span aria-hidden="true">↗</span></a>
          </div>

          <div className="filter-row" aria-label="Filter listings">
            <label>Distance<select value={params.radiusKm} onChange={(e) => setParams((p) => ({ ...p, radiusKm: Number(e.target.value) }))}><option value={25}>25 km</option><option value={50}>50 km</option><option value={100}>100 km</option><option value={200}>200 km</option></select></label>
            <label>Purpose<select value={params.purpose || ""} onChange={(e) => setParams((p) => ({ ...p, purpose: (e.target.value || undefined) as Purpose | undefined }))}><option value="">Any purpose</option><option value="breeding">Breeding</option><option value="slaughter">Slaughter</option><option value="ceremonial">Ceremonial</option><option value="lobola">Lobola</option></select></label>
            <label className="verified-filter"><input type="checkbox" checked={params.verifiedOnly} onChange={(e) => setParams((p) => ({ ...p, verifiedOnly: e.target.checked }))} /> Identity-checked sellers</label>
            <details className="location-details"><summary>Change coordinates</summary><form onSubmit={(e) => { e.preventDefault(); const longitude = Number(coords.longitude), latitude = Number(coords.latitude); if (!coords.longitude || !coords.latitude || !Number.isFinite(longitude) || !Number.isFinite(latitude) || longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) { setCoordinateError("Enter valid longitude and latitude."); return; } setCoordinateError(""); setParams((p) => ({ ...p, longitude, latitude })); }} className="coordinate-form">
              <label>Longitude<input className={input} type="number" min={-180} max={180} step="0.0001" required value={coords.longitude} onChange={(e) => setCoords((p) => ({ ...p, longitude: e.target.value }))} /></label>
              <label>Latitude<input className={input} type="number" min={-90} max={90} step="0.0001" required value={coords.latitude} onChange={(e) => setCoords((p) => ({ ...p, latitude: e.target.value }))} /></label>
              <button className="small-button">Update area</button>
              {coordinateError && <span role="alert" className="coordinate-error">{coordinateError}</span>}
            </form></details>
          </div>

          <section aria-label="Livestock results" aria-busy={loading}>
            <div className="results-summary"><p role="status">{loading ? "Finding nearby livestock…" : `${listingCount} ${demo ? "sample " : ""}listings near Polokwane`}</p>{demo && <span>Sample listings clearly labelled · Straight-line distances</span>}</div>
            {error && <div role="alert" className="error-notice"><p>{error}</p><button className="small-button" onClick={retry}>Try again</button></div>}
            <div className="listing-grid">
              {data?.features.map((f) => <LivestockCard key={f.id} listing={f as ListingFeature} onSelect={setSelected} />)}
              {loading && Array.from({ length: 3 }, (_, i) => <LivestockCardSkeleton key={`skeleton-${i}`} />)}
            </div>
            {!loading && !error && data && !data.features.length && <p className="empty-state">No livestock matches this search. Try a wider radius or another purpose.</p>}
            {data?.next_cursor && <button disabled={loading} onClick={loadMore} className="load-more">Load more listings</button>}
          </section>
        </section>

        <section className="area-section" aria-labelledby="area-heading">
          <div className="area-copy"><p className="eyebrow green-eyebrow">Less travel. More local.</p><h2 id="area-heading">Your area.<br /><em>Your next herd.</em></h2><p>See what’s available around you. Choose a distance that feels right and start a conversation with the farmer.</p><a href="#marketplace" className="area-link">Browse nearby stock <span aria-hidden="true">→</span></a></div>
          <div className="area-map">{demo ? <Suspense fallback={<div role="status" className="map-loading">Loading local map…</div>}><DemoMap data={data} buyer={params} onSelect={setSelected} /></Suspense> : <LivestockMap data={data} buyer={params} onSelect={setSelected} />}</div>
        </section>

        <section id="how-it-works" className="how-section">
          <div className="how-title"><p className="eyebrow rust-eyebrow">From browsing to meeting</p><h2>Local trade.<br />A clear next step.</h2></div>
          <ol className="steps-list"><li><span>01</span><div><h3>Choose your area</h3><p>Start with your town and a distance you’re happy to travel.</p></div></li><li><span>02</span><div><h3>Find the right stock</h3><p>Compare breeds, availability and prices. Save your favourites.</p></div></li><li><span>03</span><div><h3>Meet the farmer</h3><p>Ask questions, confirm records and inspect animals before buying.</p></div></li></ol>
          <aside className="safety-card"><span aria-hidden="true" className="safety-icon">◇</span><div><h3>A good connection starts with good questions.</h3><p>Speak to the seller, request health and ownership records, and arrange an inspection. Take the time to know what you’re buying.</p></div></aside>
        </section>
      </main>
      <footer className="site-footer"><a href="#top" className="brand">pudi<span>.</span></a><p>Local livestock. Thoughtful connections.</p><span>⌖ &nbsp;Limpopo, South Africa</span></footer>

      <dialog ref={dialog} onCancel={() => setSelected(null)} onClick={(e) => { if (e.target === dialog.current) setSelected(null); }} aria-labelledby="detail-title" className="listing-dialog">
        {selected && <><button aria-label="Close listing" onClick={() => setSelected(null)} className="dialog-close">×</button>{demo && <p className="dialog-label">Sample listing · Not for sale</p>}<h2 id="detail-title">{selected.properties.title}</h2><p className="dialog-price">{money(selected.properties.price_cents)} <small>/ animal</small></p><p className="dialog-meta">{selected.properties.town} · {selected.properties.quantity} available</p><p className="dialog-safety">Identity verification does not establish animal ownership or health. Ask for records and inspect livestock before agreeing a purchase.</p>{demo ? <DemoChat key={selected.id} /> : <ChatPanel listingId={selected.id} />}</>}
      </dialog>
    </div>
  );
}
