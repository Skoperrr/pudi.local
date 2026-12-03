import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_ORIGIN, demoListings, getDemoListings } from "./src/demoListings.ts";

const defaults = { ...DEMO_ORIGIN, radiusKm: 50, verifiedOnly: false };

test("demo pagination returns eight unique nearby listings in distance order", () => {
  const first = getDemoListings(defaults);
  assert.equal(first.features.length, 4);
  assert.equal(first.next_cursor, "4");
  const second = getDemoListings(defaults, first.next_cursor);
  assert.equal(second.next_cursor, null);
  const all = [...first.features, ...second.features];
  assert.equal(all.length, 8);
  assert.equal(new Set(all.map((listing) => listing.id)).size, 8);
  assert.deepEqual(all.map((listing) => listing.properties.distance_km), all.map((listing) => listing.properties.distance_km).sort((a,b) => a-b));
});

test("category, purpose, and verification filters work together", () => {
  const result = getDemoListings({ ...defaults, category: "goats", purpose: "breeding", verifiedOnly: true });
  assert.equal(result.features.length, 2);
  assert(result.features.every(({ properties: p }) => p.category === "goats" && p.purpose.includes("breeding") && p.is_verified_seller));
});

test("radius and changed coordinates filter geographic distances", () => {
  const nearby = getDemoListings({ ...defaults, radiusKm: 10 });
  assert(nearby.features.length > 0);
  assert(nearby.features.every((listing) => listing.properties.distance_km <= 10));
  assert.equal(getDemoListings({ ...defaults, longitude: 18.42, latitude: -33.92 }).features.length, 0);
});

test("an unmatched purpose and livestock combination returns an empty result", () => {
  assert.equal(getDemoListings({ ...defaults, category: "sheep", purpose: "lobola" }).features.length, 0);
});

test("searches do not mutate original sample distances", () => {
  getDemoListings(defaults);
  assert(demoListings.every((listing) => listing.properties.distance_km === 0));
});

test("invalid demo cursors are rejected", () => {
  for (const cursor of ["-1", "invalid", "1.5"]) assert.throws(() => getDemoListings(defaults, cursor));
});
