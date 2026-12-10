import { unstable_cache } from "next/cache";
import { cisConcerts } from "@/data/cis-artists";
import { canonicalArtistSlug } from "@/data/topArtists";
import { mergeConcertSources } from "@/lib/concert-catalog";
import { countryLabel } from "@/lib/country-label";
import { filterUpcoming } from "@/lib/dates";
import type { Concert } from "@/types";

const eventcartelTour = "https://eventcartel.com/tours/little-big-north-american-tour-2027-buy-tickets-2201";
const taiwanCalendar = "https://www.livenation.com.tw/en/event/allevents";
const philippinesCalendar = "https://www.livenation.ph/";
const parkLiveCalendar = "https://parklive.world/home";
const palNorteCalendar = "https://www.tecatepalnorte.com/en/";
const ehgLiveCalendar = "https://www.ehglive.com/events";

async function readPage(url: string): Promise<string> {
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) throw new Error(`Promoter page returned HTTP ${response.status}`);
  return response.text();
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

const parkLiveMarkets: Record<string, string> = {
  Armenia: "AM", Georgia: "GE", Kazakhstan: "KZ", Kyrgyzstan: "KG",
  Serbia: "RS", Turkey: "TR", UAE: "AE", Uzbekistan: "UZ",
};
const months = "january february march april may june july august september october november december".split(" ");

function calendarDate(year: string, monthName: string, day: string): string | undefined {
  const month = months.indexOf(monthName.toLowerCase()) + 1;
  if (!month) return;
  const date = `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
  const timestamp = Date.parse(date);
  if (Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date) return date;
}

async function loadEhgLive(): Promise<Concert[]> {
  const html = await readPage(ehgLiveCalendar);
  const concerts: Concert[] = [];
  for (const card of html.split(/(?=<h2\b)/).slice(1)) {
    const name = card.match(/^<h2\b[^>]*>([^<]+)<\/h2>/i)?.[1]
      .replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").trim();
    const date = card.match(/<time\b[^>]*datetime="(\d{4}-\d{2}-\d{2})"/i)?.[1];
    const path = card.match(/href="https:\/\/sakari-club\.com\/events\/([a-z0-9-]{1,150})"/)?.[1];
    const venue = card.replace(/<!--[^>]*-->/g, "").match(/>([^<>]+), Tbilisi<\/a>/i)?.[1].trim();
    const slug = name ? canonicalArtistSlug(name) : "";
    if (!name || !date || !path || !venue || !slug) continue;
    concerts.push({
      id: `promo-ehg-${path}`,
      artist: { name, slug, imageUrl: "", genre: "" },
      date, venue, city: "Tbilisi", countryCode: "GE", country: "Georgia",
      ticketUrl: `https://sakari-club.com/events/${path}`,
    });
  }
  if (!concerts.length) throw new Error("EHG Live calendar structure changed");
  return concerts;
}

async function loadParkLive(): Promise<Concert[]> {
  const html = await readPage(parkLiveCalendar);
  const concerts: Concert[] = [];
  for (const card of html.split(/(?=<div id="rec\d+")/)) {
    const record = card.match(/^<div id="rec(\d{1,16})"/)?.[1];
    if (!record) continue;

    // У каждой карточки афиши отдельная запись Tilda. Тексты идут в порядке
    // артист, день, месяц и год, город и страна, площадка, местное время.
    const fields = card.split(/<(?:div|a) class=['"]tn-atom(?: [^'"]*)?['"][^>]*>/)
      .slice(1)
      .map((field) => field.split(/<\/(?:div|a)>/)[0].replace(/<[^>]*>/g, "").trim())
      .filter(Boolean);
    const dayIndex = fields.findIndex((field) => /^\d{1,2}$/.test(field));
    if (dayIndex < 1) continue;
    const rawName = fields[dayIndex - 1];
    const [day, monthYear, location, venue, time] = fields.slice(dayIndex);
    const monthAndYear = monthYear?.toLowerCase().match(/^([a-z]+)\s*(20\d{2})$/);
    const date = monthAndYear ? calendarDate(monthAndYear[2], monthAndYear[1], day) : undefined;
    const [city, country] = location?.split(",").map((part) => part.trim()) ?? [];
    const countryCode = Object.hasOwn(parkLiveMarkets, country) ? parkLiveMarkets[country] : "";
    const slug = canonicalArtistSlug(rawName);
    if (!date || !city || !countryCode || !slug || !venue || !timePattern.test(time ?? "")) continue;

    const details = card.match(/\bhref=["'](\/show\/[a-z\d-]+)["']/i)?.[1];
    const name = rawName === rawName.toLowerCase()
      ? rawName.replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase())
      : rawName;
    concerts.push({
      id: `promo-park-${record}`,
      artist: { name, slug, imageUrl: "", genre: "" },
      date, time, venue, city, countryCode,
      country: countryLabel(countryCode, "en"),
      ticketUrl: details ? new URL(details, parkLiveCalendar).href : `${parkLiveCalendar}#rec${record}`,
    });
  }
  if (!concerts.length) throw new Error("Park Live calendar structure changed");
  return concerts;
}

interface PalNorteFestival {
  "@type"?: string;
  name?: string;
  location?: {
    name?: string;
    address?: { addressLocality?: string; addressCountry?: string };
  };
  performer?: { name: string; url: string }[];
}

async function loadPalNorte(): Promise<Concert[]> {
  const html = await readPage(palNorteCalendar);
  const festival = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .flatMap((match) => (JSON.parse(match[1]) as { "@graph"?: PalNorteFestival[] })["@graph"] ?? [])
    .find((entry) => entry["@type"] === "Festival");
  const city = festival?.location?.address?.addressLocality;
  const venue = festival?.location?.name;
  if (!festival?.name || !city || !venue || festival.location?.address?.addressCountry !== "MX") {
    throw new Error("Tecate Pa’l Norte festival data missing");
  }
  const festivalVenue = `${festival.name} · ${venue}`;
  const names = new Map((festival.performer ?? []).map(({ url, name }) => [url, name]));
  const concerts: Concert[] = [];

  // Дату выступления берём из состава конкретного дня, отдельно от дат абонементов.
  for (const section of html.split(/(?=<h3 id="lineup-[a-z]+")/).slice(1)) {
    const heading = section.match(/^<h3[^>]*>[a-z]+\s+([a-z]+)\s+(\d{1,2}),\s+(20\d{2})<\/h3>/i);
    const date = heading ? calendarDate(heading[3], heading[1], heading[2]) : undefined;
    if (!date) continue;
    const lineup = section.split(/<\/ul>/i)[0];
    for (const [, path] of lineup.matchAll(/href="(\/en\/lineup\/[a-z\d-]+)"/g)) {
      const performerUrl = new URL(path, palNorteCalendar).href;
      const name = names.get(performerUrl);
      if (!name) continue;
      const slug = canonicalArtistSlug(name);
      if (!slug) continue;
      concerts.push({
        id: `promo-pal-${date}-${slug}`,
        artist: { name, slug, imageUrl: "", genre: "" },
        date, venue: festivalVenue, city, countryCode: "MX", country: "Mexico",
        ticketUrl: palNorteCalendar,
      });
    }
  }
  if (!concerts.length) throw new Error("Tecate Pa’l Norte daily lineup missing");
  return concerts;
}

function sourceUrl(value: string | undefined, base: string, path: RegExp): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value, base);
    if (url.origin !== new URL(base).origin || url.username || url.password || !path.test(url.pathname)) return;
    return `${url.origin}${url.pathname}`;
  } catch {
    return;
  }
}

interface EventcartelTour {
  artists?: { title: string }[];
  events?: {
    id: number;
    url: string;
    start_date?: string;
    start_time?: string;
    location?: string;
    place?: string;
    venue?: { city?: string; title?: string };
  }[];
}

async function loadEventcartel(): Promise<Concert[]> {
  const html = await readPage(eventcartelTour);
  const payload = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!payload) throw new Error("Eventcartel tour data missing");

  const page = JSON.parse(payload) as {
    props?: { pageProps?: { dehydratedState?: { queries?: { state?: { data?: EventcartelTour } }[] } } };
  };
  const tour = page.props?.pageProps?.dehydratedState?.queries
    ?.map((query) => query.state?.data)
    .find((data) => Array.isArray(data?.events) && data?.artists?.length === 1);
  const name = tour?.artists?.[0]?.title;
  if (!name || !tour?.events || canonicalArtistSlug(name) !== "little-big") {
    throw new Error("Eventcartel tour structure changed");
  }

  return tour.events.flatMap((event): Concert[] => {
    const date = event.start_date;
    const countryCode = event.location?.match(/,\s*([A-Z]{2})$/)?.[1];
    const venue = event.venue?.title?.trim() || event.place?.trim();
    const city = event.venue?.city?.trim();
    const ticketUrl = sourceUrl(event.url, eventcartelTour, /^\/(?:en\/)?events\/concert\/[\w-]+\/?$/);
    if (!date || !datePattern.test(date) || !countryCode || !venue || !city || !ticketUrl
      || !Number.isSafeInteger(event.id) || event.id < 1) return [];

    // Сохраняем ссылки и идентификаторы уже опубликованных дат этого тура.
    const previous = cisConcerts.find((concert) =>
      concert.ticketUrl === eventcartelTour && concert.date === date && concert.countryCode === countryCode,
    );
    const time = event.start_time;
    return [{
      id: previous?.id ?? `promo-ec-${event.id}`,
      artist: previous?.artist ?? { name, slug: "little-big", imageUrl: "", genre: "" },
      city: previous?.city ?? city,
      countryCode,
      country: countryLabel(countryCode, "en"),
      venue,
      date,
      time: time && timePattern.test(time) ? time : undefined,
      ticketUrl,
    }];
  });
}

interface LiveNationEvent {
  id?: string;
  isDeleted?: boolean;
  eventDate?: string;
  eventDateTo?: string;
  showTime?: string;
  lineup?: { name?: string; type?: string; isPrimary?: boolean; image?: string }[];
  genres?: { name?: string }[];
  venue?: { name?: string; city?: string; country?: string };
}

const liveNationPath = /^\/(?:en\/)?event\/[\w-]+-edp(\d+)\/?$/;

// Страница Live Nation передаёт информацию о концерте в JSON при серверном рендеринге.
function readLiveNationEvent(html: string, id: string): LiveNationEvent | undefined {
  const payload = [...html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)<\/script>/g)]
    .map((match) => (JSON.parse(match[1]) as [number, string])[1]).join("");
  const marker = `"event":{"id":"${id}"`;
  const index = payload.indexOf(marker);
  if (index === -1) return;

  const start = index + '"event":'.length;
  // Ищем конец объекта, учитывая кавычки и фигурные скобки внутри строк.
  const objectTokens = /"(?:[^"\\]|\\.)*"|[{}]/g;
  objectTokens.lastIndex = start;
  let depth = 0;
  for (let token = objectTokens.exec(payload); token; token = objectTokens.exec(payload)) {
    if (token[0] === "{") depth += 1;
    if (token[0] === "}" && --depth === 0) {
      return JSON.parse(payload.slice(start, objectTokens.lastIndex)) as LiveNationEvent;
    }
  }
}

async function loadLiveNationEvent(url: string, countryCode: "TW" | "PH"): Promise<Concert | null> {
  const id = new URL(url).pathname.match(liveNationPath)?.[1];
  if (!id) return null;
  const event = readLiveNationEvent(await readPage(url), id);
  if (!event) throw new Error("Live Nation event structure changed");
  const expectedCountry = countryCode === "TW" ? "Taiwan" : "Philippines";
  const headliner = event.lineup?.find((entry) => entry.type === "headline" && entry.isPrimary)
    ?? event.lineup?.find((entry) => entry.type === "headline");
  const name = headliner?.name?.trim();
  const slug = name ? canonicalArtistSlug(name) : "";
  const date = event.eventDate?.slice(0, 10);
  const end = event.eventDateTo?.slice(0, 10);
  const city = event.venue?.city?.trim();
  const venue = event.venue?.name?.trim();
  if (event.isDeleted || event.venue?.country !== expectedCountry || !name || !slug || !city || !venue
    || !date || !datePattern.test(date)) return null;

  const photo = sourceUrl(headliner?.image, "https://dynamicmedia.livenationinternational.com", /^\/v\//);
  const time = event.showTime;
  return {
    id: `promo-ln-${countryCode.toLowerCase()}-${id}`,
    artist: { name, slug, imageUrl: photo ?? "", genre: event.genres?.[0]?.name ?? "" },
    date,
    dateEnd: end && datePattern.test(end) && end > date ? end : undefined,
    time: time && timePattern.test(time) ? time : undefined,
    venue,
    city,
    country: expectedCountry,
    countryCode,
    ticketUrl: url,
  };
}

const taiwanKnownEvents = [
  "/en/event/maroon-5-asia-2027-in-kaohsiung-kaohsiung-tickets-edp1689725",
  "/en/event/bruno-mars-the-romantic-tour-kaohsiung-tickets-edp1692984",
  "/en/event/blue-25th-anniversary-tour-kaohsiung-tickets-edp1701687",
];

async function loadLiveNation(calendar: string, countryCode: "TW" | "PH"): Promise<Concert[]> {
  let html = "";
  try {
    html = await readPage(calendar);
  } catch (error) {
    if (countryCode !== "TW") throw error;
  }

  const known = countryCode === "TW" ? taiwanKnownEvents : [];
  const links = [...html.matchAll(/\bhref="([^"]+)"/g)].map((match) => match[1]);
  const urls = new Set([...known, ...links].flatMap((link) => {
    const url = sourceUrl(link, calendar, liveNationPath);
    return url ? [url] : [];
  }));

  if (!urls.size) throw new Error("Live Nation calendar has no event links");
  const results = await Promise.allSettled([...urls].slice(0, 12).map((url) => loadLiveNationEvent(url, countryCode)));
  const concerts = results.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
  if (!concerts.length && results.some((result) => result.status === "rejected")) {
    throw new Error("Live Nation concert pages unavailable");
  }
  return concerts;
}

const getEventcartel = unstable_cache(loadEventcartel, ["eventcartel-tour-v1"], { revalidate: 21_600 });
const getParkLive = unstable_cache(loadParkLive, ["parklive-calendar-v1"], { revalidate: 3600 });
const getPalNorte = unstable_cache(loadPalNorte, ["pal-norte-lineup-v1"], { revalidate: 21_600 });
const getEhgLive = unstable_cache(loadEhgLive, ["ehg-live-calendar-v1"], { revalidate: 3600 });
const getLiveNationTaiwan = unstable_cache(
  () => loadLiveNation(taiwanCalendar, "TW"), ["livenation-tw-v1"], { revalidate: 21_600 },
);
const getLiveNationPhilippines = unstable_cache(
  () => loadLiveNation(philippinesCalendar, "PH"), ["livenation-ph-v1"], { revalidate: 21_600 },
);

const promoterSources = {
  eventcartel: getEventcartel,
  liveNationTaiwan: getLiveNationTaiwan,
  liveNationPhilippines: getLiveNationPhilippines,
  parkLive: getParkLive,
  palNorte: getPalNorte,
  ehgLive: getEhgLive,
};

export async function getPromoterSnapshot() {
  const sources = Object.entries(promoterSources);
  const feeds = await Promise.allSettled(sources.map(([, load]) => load()));
  const concerts: Concert[] = [];
  const counts: Record<string, number | null> = {};
  for (const [index, result] of feeds.entries()) {
    const source = sources[index][0];
    if (result.status === "fulfilled") {
      const upcoming = filterUpcoming(result.value);
      concerts.push(...upcoming);
      counts[source] = upcoming.length;
    } else {
      counts[source] = null;
    }
  }
  return { concerts, counts };
}

export async function getPromoterConcerts(): Promise<Concert[]> {
  return (await getPromoterSnapshot()).concerts;
}

export async function getSupplementalConcerts(): Promise<Concert[]> {
  const promoters = await getPromoterConcerts();
  const refreshed = new Set(promoters.map((concert) => concert.id));
  return filterUpcoming(mergeConcertSources(promoters, cisConcerts.filter((concert) => !refreshed.has(concert.id))));
}
