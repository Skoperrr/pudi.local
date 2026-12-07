import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TOWN, LIMPOPO_TOWNS } from "./src/towns.ts";
import { DEMO_ORIGIN, getDemoListings } from "./src/demoListings.ts";

const nearby = ({ latitude, longitude }, radiusKm = 50) =>
  getDemoListings({ latitude, longitude, radiusKm, verifiedOnly: false });

test("town IDs are unique and coordinates fall in the Limpopo pilot area", () => {
  assert.equal(new Set(LIMPOPO_TOWNS.map(({ id }) => id)).size, LIMPOPO_TOWNS.length);
  for (const town of LIMPOPO_TOWNS) {
    assert(town.latitude >= -25 && town.latitude <= -22, town.label);
    assert(town.longitude >= 27 && town.longitude <= 32, town.label);
  }
});

test("the default town uses the same search centre as the original demo", () => {
  assert.equal(DEFAULT_TOWN.id, "polokwane");
  assert.equal(DEFAULT_TOWN.latitude, DEMO_ORIGIN.latitude);
  assert.equal(DEFAULT_TOWN.longitude, DEMO_ORIGIN.longitude);
});

test("changing towns and radius changes the demo search", () => {
  assert(nearby(DEFAULT_TOWN).features.length > 0);
  const musina = LIMPOPO_TOWNS.find(({ id }) => id === "musina");
  assert.equal(nearby(musina).features.length, 0);
  const narrow = nearby(DEFAULT_TOWN, 25);
  assert(narrow.features.every(({ properties }) => properties.distance_km <= 25));
});
