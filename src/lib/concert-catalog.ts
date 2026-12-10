import { slugify } from "@/lib/slug";
import type { Concert } from "@/types";

function eventKey(concert: Concert): string {
  const venue = slugify(concert.venue);
  if (!venue) return "";
  return [concert.artist.slug, concert.countryCode, slugify(concert.city), concert.date, concert.dateEnd ?? "", venue].join("|");
}

export function mergeConcertSources(live: Concert[], curated: Concert[]): Concert[] {
  // У фестиваля один ID может встречаться у нескольких участников.
  const unique = new Map<string, Concert>();
  const schedules = new Map<string, Set<string>>();

  for (const concert of [...live, ...curated]) {
    const identity = `${concert.artist.slug}|${concert.id}`;
    if (unique.has(identity)) continue;
    unique.set(identity, concert);
    const key = eventKey(concert);
    if (!key || !concert.time) continue;
    const times = schedules.get(key) ?? new Set<string>();
    times.add(concert.time.slice(0, 5));
    schedules.set(key, times);
  }

  const shows = new Map<string, Concert>();
  for (const [identity, concert] of unique) {
    const key = eventKey(concert);
    const times = schedules.get(key);
    const time = concert.time?.slice(0, 5) ?? (times?.size === 1 ? [...times][0] : "");
    const slot = key ? `${key}|${time}` : identity;
    const previous = shows.get(slot);
    if (!previous) shows.set(slot, concert);
    else if (!previous.time && time) shows.set(slot, { ...previous, time });
  }
  return [...shows.values()];
}
