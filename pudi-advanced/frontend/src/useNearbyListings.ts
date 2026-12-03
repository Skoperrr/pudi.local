import useSWRInfinite from "swr/infinite";
import { getDemoListings } from "./demoListings";
import type { ListingCollection, SearchParams } from "./types";

type ListingKey = ["demo" | "live", string, string | null];

async function fetchListings([mode, searchKey, cursor]: ListingKey): Promise<ListingCollection> {
  const params: SearchParams = JSON.parse(searchKey);
  if (mode === "demo") return getDemoListings(params, cursor);
  const query = new URLSearchParams({
    longitude: String(params.longitude), latitude: String(params.latitude),
    radius_km: String(params.radiusKm), verified_only: String(params.verifiedOnly), limit: "50",
  });
  if (params.category) query.set("category", params.category);
  if (params.purpose) query.set("purpose", params.purpose);
  if (cursor) query.set("cursor", cursor);
  let response: Response;
  try {
    response = await fetch(`/api/listings/nearby?${query}`, {
      signal: AbortSignal.timeout(15000), credentials: "same-origin", cache: "no-store",
    });
  } catch (error) {
    throw new Error(error instanceof DOMException && error.name === "TimeoutError"
      ? "The connection is taking too long. Try again."
      : "The live backend is unavailable. You can switch to the demo to explore sample listings.");
  }
  if (!response.ok) throw new Error(response.status === 400
    ? "This result page expired. Start a new search."
    : `Live search is unavailable (${response.status}). The FastAPI backend must be configured separately from the demo.`);
  const incoming: ListingCollection = await response.json();
  if (incoming.type !== "FeatureCollection" || !Array.isArray(incoming.features) || incoming.features.some((feature) =>
    feature.geometry?.type !== "Point" || !Array.isArray(feature.geometry.coordinates) ||
    feature.geometry.coordinates.length < 2 || feature.geometry.coordinates.some((value) => !Number.isFinite(value)),
  )) throw new Error("The server returned invalid map data.");
  return incoming;
}

export function useNearbyListings(params: SearchParams, demo = false) {
  const searchKey = JSON.stringify(params);
  const { data: pages, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite<ListingCollection, Error>(
    (index: number, previous: ListingCollection | null): ListingKey | null => {
      if (index > 0 && !previous?.next_cursor) return null;
      return [demo ? "demo" : "live", searchKey, index === 0 ? null : previous!.next_cursor];
    },
    fetchListings,
    { revalidateOnFocus: !demo, shouldRetryOnError: false, persistSize: false },
  );
  const last = pages?.at(-1);
  const data: ListingCollection | null = last ? {
    ...last,
    features: [...new Map(pages!.flatMap((page) => page.features).map((feature) => [feature.id, feature])).values()],
  } : null;
  const loading = isLoading || (!error && isValidating && !!pages && !pages[size - 1]);
  return {
    data, loading, error: error?.message ?? null,
    retry: () => { void mutate().catch(() => undefined); },
    loadMore: () => {
      if (!loading && data?.next_cursor) void setSize(size + 1).catch(() => undefined);
    },
  };
}
