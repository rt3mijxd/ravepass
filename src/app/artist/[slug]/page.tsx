"use client";

import { formatConcertDate } from "@/lib/dates";
import { concertLocation } from "@/lib/country-label";
import { use, useState, useMemo, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { getVisaStatus, isVisaFree } from "@/data/visas";
import { findFlightRoute } from "@/data/flights";
import SearchableSelect from "@/components/SearchableSelect";
import ArtistMiniMap from "@/components/ArtistMiniMap";
import SubscribeButton from "@/components/SubscribeButton";
import { useSettings } from "@/components/SettingsContext";
import { t } from "@/lib/i18n";
import { displayMoney, formatMoney } from "@/lib/prices";
import { usePriceQuotes } from "@/lib/use-price-quotes";
import { getPassportOptions } from "@/data/passports";
import { getCityOptions } from "@/data/cities";
import type { Concert } from "@/types";

function unslugify(slug: string): string {
  return slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export default function ArtistPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { lang, currency, passport, setPassport, originCity, setOriginCity } = useSettings();
  const quotes = usePriceQuotes();
  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [artistInfo, setArtistInfo] = useState<{ name: string; imageUrl: string; genre: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const [visaFreeOnly, setVisaFreeOnly] = useState(false);
  const [directOnly, setDirectOnly] = useState(false);

  const passportOpts = getPassportOptions(lang);
  const cityOpts = getCityOptions(lang);

  useEffect(() => {
    const artistName = unslugify(slug);
    fetch(`/api/artist?name=${encodeURIComponent(artistName)}`)
      .then((res) => {
        if (!res.ok) throw new Error("Could not load artist concerts");
        return res.json();
      })
      .then((data) => {
        if (data.concerts && Array.isArray(data.concerts)) {
          setConcerts(data.concerts);
        }
        if (data.artist) {
          setArtistInfo(data.artist);
        }
      })
      .catch(() => setCatalogError(true))
      .finally(() => setLoading(false));
  }, [slug]);

  // Концерты с учётом фильтров «без визы» и «прямые рейсы»
  const filteredConcerts = useMemo(() => {
    return concerts.filter((c) => {
      if (visaFreeOnly && !isVisaFree(getVisaStatus(c.countryCode, passport))) return false;
      if (directOnly) {
        const f = findFlightRoute(originCity, c.city);
        if (!f || !f.direct) return false;
      }
      return true;
    });
  }, [concerts, visaFreeOnly, directOnly, passport, originCity]);

  const availableConcerts = directOnly
    ? concerts.filter((concert) => findFlightRoute(originCity, concert.city)?.direct)
    : concerts;
  const visaFreeCount = availableConcerts.filter((concert) => isVisaFree(getVisaStatus(concert.countryCode, passport))).length;
  const tourDates = useMemo(() => concerts
    .flatMap((concert) => [concert.date, concert.dateEnd ?? concert.date]).filter(Boolean).sort(), [concerts]);

  // Страны выступлений для мини-карты (с учётом фильтров)
  const countryCodes = useMemo(
    () => Array.from(new Set(filteredConcerts.map((c) => c.countryCode).filter(Boolean))),
    [filteredConcerts],
  );

  const displayName = artistInfo?.name || unslugify(slug);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        {/* Профиль */}
        <div className="flex gap-5 items-start">
          <div className="skeleton w-24 h-24 rounded-xl flex-shrink-0" />
          <div className="space-y-2 pt-2 flex-1">
            <div className="skeleton h-6 w-1/2 rounded" />
            <div className="skeleton h-4 w-1/4 rounded" />
          </div>
        </div>
        <div className="skeleton h-11 w-full sm:w-56 rounded-xl" />
        <div className="grid grid-cols-2 gap-3">
          <div className="skeleton h-11 rounded-xl" />
          <div className="skeleton h-11 rounded-xl" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid grid-cols-2 sm:grid-cols-1 gap-3">
            <div className="skeleton h-20 rounded-xl" />
            <div className="skeleton h-20 rounded-xl" />
          </div>
          <div className="skeleton rounded-xl" style={{ aspectRatio: "460/230" }} />
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-20 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (concerts.length === 0 && !artistInfo) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold mb-4">{t(catalogError ? "empty.catalog_unavailable" : "artist.not_found", lang)}</h1>
        <Link href="/" className="inline-block text-sm font-medium text-orange-400 bg-orange-500/10 border border-orange-500/30 rounded-xl px-5 py-2.5 hover:bg-orange-500/20 transition-colors">
          {t("nav.back_home", lang)}
        </Link>
      </div>
    );
  }

  const monthFormat = new Intl.DateTimeFormat(lang, { month: "short", year: "numeric", timeZone: "UTC" });
  const firstDate = tourDates[0];
  const lastDate = tourDates.at(-1);
  const tourRange = firstDate && lastDate
    ? monthFormat.formatRange(new Date(firstDate + "T12:00:00Z"), new Date(lastDate + "T12:00:00Z"))
    : null;
  const image = artistInfo?.imageUrl || concerts[0]?.artist.imageUrl;
  const genre = artistInfo?.genre || concerts[0]?.artist.genre;

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:space-y-5 sm:py-7">
      <Link href="/" className="rp-button">{t("nav.back_all", lang)}</Link>

      <header className="rp-panel rp-page-hero p-4 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4 sm:gap-5">
            {image ? (
              <Image src={image} alt="" width={112} height={112}
                className="size-20 shrink-0 rounded-2xl border border-white/10 object-cover sm:size-28" unoptimized />
            ) : (
              <div aria-hidden="true" className="grid size-20 shrink-0 place-items-center rounded-2xl bg-orange-500/10 text-3xl text-orange-700 sm:size-28 dark:text-orange-300">♪</div>
            )}
            <div className="min-w-0">
              <h1 className="text-balance wrap-anywhere text-[clamp(1.8rem,5vw,3rem)] leading-tight font-bold tracking-[-0.045em]">{displayName}</h1>
              {(genre || tourRange) && (
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{[genre, tourRange].filter(Boolean).join(" · ")}</p>
              )}
            </div>
          </div>
          <SubscribeButton artistSlug={slug} artistName={displayName} passport={passport} originCity={originCity} />
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(265px,320px)]">
        <section className="min-w-0 space-y-3">
          <div className="rp-panel space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <SearchableSelect label={t("filter.passport", lang)} options={passportOpts} value={passport}
                onChange={setPassport} searchPlaceholder={t("filter.find_passport", lang)} />
              <SearchableSelect label={t("filter.origin_city", lang)} options={cityOpts} value={originCity}
                onChange={setOriginCity} searchPlaceholder={t("filter.find_city", lang)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rp-chip" aria-pressed={!visaFreeOnly}
                onClick={() => setVisaFreeOnly(false)}>
                {t("section.all_concerts", lang)} <span className="tabular-nums">{availableConcerts.length}</span>
              </button>
              <button type="button" className="rp-visa-chip" aria-pressed={visaFreeOnly}
                onClick={() => setVisaFreeOnly(!visaFreeOnly)}>
                {t("filter.visa_free", lang)} <span className="tabular-nums">{visaFreeCount}</span>
              </button>
              <button type="button" className="rp-chip" aria-pressed={directOnly}
                onClick={() => setDirectOnly(!directOnly)}>
                {t("filter.direct_flights", lang)}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1 pt-1">
            <h2 className="text-lg font-semibold tracking-tight">{t("section.concerts", lang)}</h2>
            <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{t("artist.showing_results", lang)
              .replace("{shown}", String(filteredConcerts.length)).replace("{total}", String(concerts.length))}</p>
          </div>
          {filteredConcerts.length === 0 && (
            <p className="text-sm text-zinc-400 dark:text-zinc-500 py-4">{t("empty.no_concerts", lang)}</p>
          )}
          {filteredConcerts.map((concert) => {
            const visa = getVisaStatus(concert.countryCode, passport);
            const flight = findFlightRoute(originCity, concert.city);
            const price = displayMoney(concert.priceMin, concert.currency, currency, quotes);
            return (
              <a key={concert.id} href={`/concert/${concert.id}`}
                className="rp-focus rp-panel block p-4 transition-colors hover:border-orange-600/45 dark:hover:border-orange-400/50">
                <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
                  <div>
                    <p className="font-medium">{concertLocation(concert, lang)}</p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      {formatConcertDate(concert, lang, { day: "numeric", month: "long", year: "numeric" })}
                      {concert.time ? `, ${concert.time.slice(0, 5)}` : ""}
                    </p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">{concert.venue}</p>
                    {price && (
                      <p className="text-xs text-zinc-600 mt-0.5">
                        {t("artist.from", lang)} {formatMoney(price, lang)}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-start gap-1.5 sm:justify-end">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        visa === "visa_free" ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                          : isVisaFree(visa) ? "bg-amber-500/15 text-amber-900 dark:text-amber-300"
                            : visa === "unknown" ? "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300"
                              : "bg-red-500/15 text-red-800 dark:text-red-300"
                      }`}>
                        {t(`visa.${visa}` as Parameters<typeof t>[0], lang)}
                      </span>
                    {flight ? (
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        flight.direct ? "bg-blue-500/15 text-blue-800 dark:text-blue-300" : "bg-amber-500/15 text-amber-900 dark:text-amber-300"
                      }`}>
                        {flight.direct ? t("flight.direct_full", lang) : t("flight.connection_full", lang)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </a>
            );
          })}
        </section>
        <ArtistMiniMap countryCodes={countryCodes} lang={lang} />
      </div>
    </div>
  );
}
