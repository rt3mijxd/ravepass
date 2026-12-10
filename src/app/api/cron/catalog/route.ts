import { getFeaturedSnapshot } from "@/lib/featured-concerts";
import { getPromoterSnapshot } from "@/lib/promoter-concerts";

export const maxDuration = 180;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const [catalog, promoters] = await Promise.all([
      process.env.TICKETMASTER_API_KEY ? getFeaturedSnapshot().catch(() => null) : Promise.resolve(null),
      getPromoterSnapshot(),
    ]);
    const discoveredTours = new Set(catalog?.concerts.filter(({ artist }) => artist.discoveryRank !== undefined)
      .map(({ artist }) => artist.slug));
    const report = {
      ok: catalog !== null && Object.values(promoters.counts).every((count) => count !== null),
      catalogUpdatedAt: catalog?.updatedAt ?? null,
      ticketmasterEvents: catalog?.concerts.length ?? null,
      discoveredTours: discoveredTours.size,
      promoterEvents: promoters.concerts.length,
      sources: promoters.counts,
    };
    console.info("Catalog cron", report);
    return Response.json(report, { status: catalog || promoters.concerts.length ? 200 : 502 });
  } catch {
    return Response.json({ error: "catalog_unavailable" }, { status: 502 });
  }
}
