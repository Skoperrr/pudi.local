// Approximate town centres for the Limpopo pilot, not pickup or farm addresses.
export type SearchArea = { id: string; label: string; latitude: number; longitude: number };

export const LIMPOPO_TOWNS: readonly SearchArea[] = [
  { id: "bela-bela", label: "Bela-Bela", latitude: -24.885, longitude: 28.295 },
  { id: "giyani", label: "Giyani", latitude: -23.303, longitude: 30.718 },
  { id: "jane-furse", label: "Jane Furse", latitude: -24.761, longitude: 29.87 },
  { id: "lephalale", label: "Lephalale", latitude: -23.683, longitude: 27.744 },
  { id: "lebowakgomo", label: "Lebowakgomo", latitude: -24.294, longitude: 29.482 },
  { id: "makhado", label: "Louis Trichardt (Makhado)", latitude: -23.043, longitude: 29.904 },
  { id: "modimolle", label: "Modimolle", latitude: -24.702, longitude: 28.407 },
  { id: "mokopane", label: "Mokopane", latitude: -24.184, longitude: 29.009 },
  { id: "musina", label: "Musina", latitude: -22.349, longitude: 30.041 },
  { id: "phalaborwa", label: "Phalaborwa", latitude: -23.948, longitude: 31.141 },
  { id: "polokwane", label: "Polokwane", latitude: -23.9045, longitude: 29.4689 },
  { id: "thohoyandou", label: "Thohoyandou", latitude: -22.945, longitude: 30.485 },
  { id: "tzaneen", label: "Tzaneen", latitude: -23.833, longitude: 30.163 },
];

export const DEFAULT_TOWN = LIMPOPO_TOWNS.find((town) => town.id === "polokwane")!;
