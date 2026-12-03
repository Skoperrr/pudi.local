import distance from "@turf/distance";
import type { ListingCollection, ListingFeature, SearchParams } from "./types";

export const DEMO_ORIGIN = { longitude: 29.4689, latitude: -23.9045 };
export const DEMO_PAGE_SIZE = 4;

export const demoListings: ListingFeature[] = [
  {
    type: "Feature", id: "demo-nguni-heifers",
    geometry: { type: "Point", coordinates: [29.51, -23.94] },
    properties: {
      title: "Nguni breeding heifers", category: "cattle", breed: "Nguni",
      town: "Polokwane", price_cents: 1450000, quantity: 6,
      image_url: "/demo/cattle.png", purpose: ["breeding", "lobola"],
      seller_name: "Marula Farm · demo", is_verified_seller: true, distance_km: 0,
    },
  },
  {
    type: "Feature", id: "demo-boer-goats",
    geometry: { type: "Point", coordinates: [29.38, -23.85] },
    properties: {
      title: "Boer goats, ready for your herd", category: "goats", breed: "Boer",
      town: "Seshego", price_cents: 280000, quantity: 12,
      image_url: "/demo/goats.png", purpose: ["breeding", "ceremonial"],
      seller_name: "Motswako Smallholding · demo", is_verified_seller: true, distance_km: 0,
    },
  },
  {
    type: "Feature", id: "demo-dorper-ewes",
    geometry: { type: "Point", coordinates: [29.60, -23.98] },
    properties: {
      title: "Dorper ewes from a small flock", category: "sheep", breed: "Dorper",
      town: "Dalmada", price_cents: 240000, quantity: 8,
      image_url: "/demo/sheep.png", purpose: ["breeding"],
      seller_name: "Acacia Fields · demo", is_verified_seller: false, distance_km: 0,
    },
  },
  {
    type: "Feature", id: "demo-ceremonial-goats",
    geometry: { type: "Point", coordinates: [29.25, -23.92] },
    properties: {
      title: "Boer goats for family occasions", category: "goats", breed: "Boer",
      town: "Moletjie", price_cents: 220000, quantity: 10,
      image_url: "/demo/goats.png", purpose: ["ceremonial", "slaughter"],
      seller_name: "Kudu Ridge · demo", is_verified_seller: false, distance_km: 0,
    },
  },
  {
    type: "Feature", id: "demo-nguni-cattle",
    geometry: { type: "Point", coordinates: [29.69, -23.82] },
    properties: {
      title: "Nguni cattle for lobola", category: "cattle", breed: "Nguni",
      town: "Mankweng", price_cents: 1250000, quantity: 5,
      image_url: "/demo/cattle.png", purpose: ["lobola", "ceremonial"],
      seller_name: "Moringa Pastures · demo", is_verified_seller: true, distance_km: 0,
    },
  },
  {
    type: "Feature", id: "demo-dorper-wethers",
    geometry: { type: "Point", coordinates: [29.46, -24.12] },
    properties: {
      title: "Well-grown Dorper wethers", category: "sheep", breed: "Dorper",
      town: "Lebowakgomo", price_cents: 195000, quantity: 16,
      image_url: "/demo/sheep.png", purpose: ["slaughter", "ceremonial"],
      seller_name: "Olive Grove Farm · demo", is_verified_seller: true, distance_km: 0,
    },
  },
  {
    type: "Feature", id: "demo-boer-breeding-pair",
    geometry: { type: "Point", coordinates: [29.76, -23.70] },
    properties: {
      title: "Boer breeding pair", category: "goats", breed: "Boer",
      town: "Mankweng surrounds", price_cents: 390000, quantity: 2,
      image_url: "/demo/goats.png", purpose: ["breeding"],
      seller_name: "Bushveld Homestead · demo", is_verified_seller: true, distance_km: 0,
    },
  },
  {
    type: "Feature", id: "demo-nguni-herd",
    geometry: { type: "Point", coordinates: [29.20, -24.12] },
    properties: {
      title: "Small Nguni starter herd", category: "cattle", breed: "Nguni",
      town: "Polokwane surrounds", price_cents: 1580000, quantity: 4,
      image_url: "/demo/cattle.png", purpose: ["breeding", "lobola"],
      seller_name: "Red Earth Ranch · demo", is_verified_seller: false, distance_km: 0,
    },
  },
];

export function getDemoListings(params: SearchParams, cursor: string | null = null): ListingCollection {
  const offset = cursor === null ? 0 : Number(cursor);
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("Invalid demo page.");
  const matches = demoListings
    .map((listing) => ({
      ...listing,
      properties: {
        ...listing.properties,
        distance_km: distance(
          [params.longitude, params.latitude],
          listing.geometry.coordinates,
          { units: "kilometers" },
        ),
      },
    }))
    .filter(({ properties: p }) =>
      p.distance_km <= params.radiusKm &&
      (!params.category || p.category === params.category) &&
      (!params.purpose || p.purpose.includes(params.purpose)) &&
      (!params.verifiedOnly || p.is_verified_seller),
    )
    .sort((a, b) => a.properties.distance_km - b.properties.distance_km);
  return {
    type: "FeatureCollection",
    location_precision: "approximate",
    features: matches.slice(offset, offset + DEMO_PAGE_SIZE).map((listing) => ({
      ...listing,
      properties: { ...listing.properties, distance_km: Number(listing.properties.distance_km.toFixed(1)) },
    })),
    next_cursor: offset + DEMO_PAGE_SIZE < matches.length ? String(offset + DEMO_PAGE_SIZE) : null,
  };
}
