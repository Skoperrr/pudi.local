import catalog from "./town-catalog.json" with { type: "json" };

export type SearchArea = { id: string; label: string; latitude: number; longitude: number; province?: string };
export type Town = SearchArea & { province: string; aliases?: string[] };

export const SOUTH_AFRICAN_TOWNS: readonly Town[] = catalog;
export const PROVINCES = [...new Set(SOUTH_AFRICAN_TOWNS.map(({ province }) => province))].sort();
export const DEFAULT_TOWN = SOUTH_AFRICAN_TOWNS.find((town) => town.id === "polokwane")!;

const provinceCentres = [
  "Polokwane", "Johannesburg", "Cape Town", "Durban", "Gqeberha",
  "Bloemfontein", "Mbombela", "Kimberley", "Mahikeng",
];
const suggestedTowns = provinceCentres.flatMap((name) =>
  SOUTH_AFRICAN_TOWNS.filter((town) => town.label === name),
);

function normalize(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const index = SOUTH_AFRICAN_TOWNS.map((town) => {
  const names = [town.label, ...(town.aliases ?? [])].map(normalize);
  return { town, names, words: normalize([town.province, ...names].join(" ")).split(" ") };
});

export function searchTowns(input: string, province?: string) {
  const query = normalize(input);
  if (!query) return province
    ? SOUTH_AFRICAN_TOWNS.filter((town) => town.province === province)
    : suggestedTowns;
  const terms = query.split(" ");
  return index.flatMap(({ town, names, words }) => {
    if (province && town.province !== province) return [];
    if (!terms.every((term) => words.some((word) => word.startsWith(term)))) return [];
    const rank = names.includes(query) ? 0 : names.some((name) => name.startsWith(query)) ? 1 : 2;
    return [{ town, rank }];
  }).sort((a, b) => a.rank - b.rank).slice(0, 12).map(({ town }) => town);
}

export function townCaption(town: SearchArea) {
  return town.province && !town.label.endsWith(`(${town.province})`)
    ? `${town.label}, ${town.province}`
    : town.label;
}
