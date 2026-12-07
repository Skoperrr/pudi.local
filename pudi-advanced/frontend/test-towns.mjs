import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_TOWN, SOUTH_AFRICAN_TOWNS, searchTowns } from "./src/towns.ts";
import { DEMO_ORIGIN, getDemoListings } from "./src/demoListings.ts";

const nearby = ({ latitude, longitude }, radiusKm = 50) =>
  getDemoListings({ latitude, longitude, radiusKm, verifiedOnly: false });

test("buyer and seller catalogues match and cover all nine provinces", () => {
  const seller = JSON.parse(readFileSync(new URL("../backend/town-catalog.json", import.meta.url)));
  assert.deepEqual(SOUTH_AFRICAN_TOWNS, seller);
  assert.equal(new Set(seller.map(({ province }) => province)).size, 9);
  assert.equal(new Set(seller.map(({ id }) => id)).size, seller.length);
  assert.equal(new Set(seller.map(({ label }) => label)).size, seller.length);
  for (const town of seller) {
    assert(town.latitude >= -35 && town.latitude <= -22, town.label);
    assert(town.longitude >= 16 && town.longitude <= 33, town.label);
  }
});

test("town search disambiguates names and recognises former names", () => {
  assert.deepEqual(searchTowns("middelburg").map(({ province }) => province).sort(), ["Eastern Cape", "Mpumalanga"]);
  assert.equal(searchTowns("middelburg eastern cape")[0].province, "Eastern Cape");
  assert.equal(searchTowns("port elizabeth")[0].label, "Gqeberha");
  assert.equal(searchTowns("cape town")[0].label, "Cape Town");
  assert.equal(searchTowns("zzz no place").length, 0);
});

test("town search limits results to the selected province", () => {
  assert.deepEqual(searchTowns("", "Gauteng"), SOUTH_AFRICAN_TOWNS.filter(({ province }) => province === "Gauteng"));
  assert.deepEqual(searchTowns("middelburg", "Mpumalanga").map(({ label }) => label), ["Middelburg (Mpumalanga)"]);
  assert.equal(searchTowns("cape town", "Gauteng").length, 0);
  assert.equal(searchTowns("mamelodi", "Gauteng")[0].id, "979635");
  assert.equal(searchTowns("mamelodi", "Mpumalanga")[0].label, "Mamelodi");
});

test("the default town uses the same search centre as the original demo", () => {
  assert.equal(DEFAULT_TOWN.id, "polokwane");
  assert.equal(DEFAULT_TOWN.latitude, DEMO_ORIGIN.latitude);
  assert.equal(DEFAULT_TOWN.longitude, DEMO_ORIGIN.longitude);
});

test("changing towns and radius changes the demo search", () => {
  assert(nearby(DEFAULT_TOWN).features.length > 0);
  assert.equal(nearby(searchTowns("Cape Town")[0]).features.length, 0);
  const narrow = nearby(DEFAULT_TOWN, 25);
  assert(narrow.features.every(({ properties }) => properties.distance_km <= 25));
});
