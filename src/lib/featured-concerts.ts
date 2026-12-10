import { unstable_cache } from "next/cache";
import { fetchFeaturedConcerts } from "@/lib/ticketmaster";

// Главная, карта и задача по расписанию используют один кэш.
const readFeatured = unstable_cache(
  async () => ({ concerts: await fetchFeaturedConcerts(), updatedAt: new Date().toISOString() }),
  ["featured-concerts-v5"],
  { revalidate: 21_600 },
);

let inFlight: ReturnType<typeof readFeatured> | undefined;

export function getFeaturedSnapshot() {
  inFlight ??= readFeatured().finally(() => { inFlight = undefined; });
  return inFlight;
}

export async function getFeaturedCached() {
  return (await getFeaturedSnapshot()).concerts;
}
