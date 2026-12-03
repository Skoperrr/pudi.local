import { useEffect, useState } from "react";
import { divIcon } from "leaflet";
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { money, type ListingCollection, type ListingFeature } from "./types";

type Buyer = { longitude: number; latitude: number };

function SearchCenter({ buyer }: { buyer: Buyer }) {
  const map = useMap();
  useEffect(() => {
    map.setView([buyer.latitude, buyer.longitude], 10, { animate: false });
  }, [map, buyer.latitude, buyer.longitude]);
  return <CircleMarker center={[buyer.latitude, buyer.longitude]} radius={6} pathOptions={{ color: "#fffdf8", weight: 2, fillColor: "#252d25", fillOpacity: 1 }}><Popup>Search center</Popup></CircleMarker>;
}

export default function DemoMap({ data, buyer, onSelect }: {
  data: ListingCollection | null;
  buyer: Buyer;
  onSelect: (listing: ListingFeature) => void;
}) {
  const [error, setError] = useState(false);
  return (
    <section aria-label="Demo livestock map" className="overflow-hidden rounded-xl border border-[#D5D9CD] bg-[#FFFDF8]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5D9CD] px-4 py-3">
        <h2 className="text-sm font-semibold">Explore the area</h2>
        <span className="text-xs text-[#5E675E]">Fictional farm locations</span>
      </div>
      <MapContainer center={[buyer.latitude, buyer.longitude]} zoom={10} scrollWheelZoom={false} style={{ height: 420, width: "100%", zIndex: 0 }}>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          eventHandlers={{ tileerror: () => setError(true) }}
        />
        <SearchCenter buyer={buyer} />
        {(data?.features ?? []).map((raw) => {
          const listing = raw as ListingFeature;
          const icon = divIcon({
            className: `demo-map-pin ${listing.properties.is_verified_seller ? "demo-map-pin-verified" : ""}`,
            html: `<span>${money(listing.properties.price_cents).replace(/,00$/, "")}</span>`,
            iconSize: [84, 44], iconAnchor: [42, 44], popupAnchor: [0, -44],
          });
          return <Marker key={listing.id} position={[listing.geometry.coordinates[1], listing.geometry.coordinates[0]]} icon={icon} title={`Map: ${listing.properties.title}`} alt={`Map: ${listing.properties.title}`}>
            <Popup>
              <div className="max-w-52 text-[#252D25]">
                <p className="text-sm font-semibold">{listing.properties.title}</p>
                <p className="text-xs">Sample listing · {listing.properties.town}</p>
                <button onClick={() => onSelect(listing)} className="min-h-11 rounded-lg bg-[#A8442F] px-3 text-sm text-white">View sample listing</button>
              </div>
            </Popup>
          </Marker>;
        })}
      </MapContainer>
      {error && <p role="status" className="px-4 pt-3 text-sm">Some map tiles are unavailable. All sample listings remain available in the list.</p>}
      <p className="px-4 py-3 text-xs leading-5 text-[#5E675E]">Pins follow your loaded results. Green pins illustrate verified sellers; verification is fictional in this demo.</p>
    </section>
  );
}
