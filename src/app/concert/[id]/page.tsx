"use client";

import { formatConcertDate } from "@/lib/dates";
import { concertLocation } from "@/lib/country-label";
import { use, useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { track } from "@vercel/analytics";
import { getVisaStatus, getVisaDetails, getVerifiedVisaRule, VISA_LAST_UPDATED } from "@/data/visas";
import { findFlightRoute, getAviasalesUrl } from "@/data/flights";
import SearchableSelect from "@/components/SearchableSelect";
import { useSettings } from "@/components/SettingsContext";
import { t } from "@/lib/i18n";
import { displayMoney, formatMoney, formatPriceRange } from "@/lib/prices";
import { usePriceQuotes } from "@/lib/use-price-quotes";
import { getPassportOptions } from "@/data/passports";
import { getCityOptions, getCityName } from "@/data/cities";
import type { Concert, VisaStatus } from "@/types";

const visaStyles: Record<VisaStatus, { box: string; text: string }> = {
  visa_free: { box: "border-emerald-500/30 bg-emerald-500/10", text: "text-emerald-800 dark:text-emerald-300" },
  visa_on_arrival: { box: "border-lime-500/30 bg-lime-500/10", text: "text-lime-800 dark:text-lime-300" },
  evisa: { box: "border-amber-500/30 bg-amber-500/10", text: "text-amber-800 dark:text-amber-300" },
  eta: { box: "border-sky-500/30 bg-sky-500/10", text: "text-sky-800 dark:text-sky-300" },
  entry_restricted: { box: "border-red-500/30 bg-red-500/10", text: "text-red-800 dark:text-red-300" },
  unknown: { box: "border-zinc-500/30 bg-zinc-500/10", text: "text-zinc-700 dark:text-zinc-300" },
  visa_required: { box: "border-red-500/30 bg-red-500/10", text: "text-red-800 dark:text-red-300" },
};

export default function ConcertPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { lang, currency, passport, setPassport, originCity, setOriginCity } = useSettings();
  const quotes = usePriceQuotes();
  const [concert, setConcert] = useState<Concert | null>(null);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(false);

  const passportOpts = getPassportOptions(lang);
  const cityOpts = getCityOptions(lang);

  useEffect(() => {
    fetch(`/api/concert/${encodeURIComponent(id)}`)
      .then((res) => {
        if (res.status === 404) return null;
        if (!res.ok) throw new Error("Could not load concert");
        return res.json();
      })
      .then((data) => setConcert(data))
      .catch(() => setCatalogError(true))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        {/* Шапка */}
        <div className="flex gap-5 items-start">
          <div className="skeleton w-24 h-24 rounded-xl flex-shrink-0" />
          <div className="space-y-2 pt-2 flex-1">
            <div className="skeleton h-6 w-1/2 rounded" />
            <div className="skeleton h-4 w-2/3 rounded" />
            <div className="skeleton h-4 w-1/3 rounded" />
          </div>
        </div>
        <div className="skeleton h-40 rounded-xl" />
        <div className="skeleton h-28 rounded-xl" />
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="skeleton h-12 flex-1 rounded-xl" />
          <div className="skeleton h-12 flex-1 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!concert) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold mb-4">{t(catalogError ? "empty.catalog_unavailable" : "concert.not_found", lang)}</h1>
        <Link href="/" className="inline-block text-sm font-medium text-orange-400 bg-orange-500/10 border border-orange-500/30 rounded-xl px-5 py-2.5 hover:bg-orange-500/20 transition-colors">
          {t("nav.back_home", lang)}
        </Link>
      </div>
    );
  }

  const visa = getVisaStatus(concert.countryCode, passport);
  const verifiedVisa = getVerifiedVisaRule(concert.countryCode, passport);
  const visaDets = getVisaDetails(concert.countryCode, passport, lang);
  const flight = findFlightRoute(originCity, concert.city);
  const dateFormatted = formatConcertDate(concert, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const ticketMin = displayMoney(concert.priceMin, concert.currency, currency, quotes);
  const ticketMax = displayMoney(concert.priceMax, concert.currency, currency, quotes);
  const flightMin = displayMoney(flight?.priceRange[0], "RUB", currency, quotes);
  const flightMax = displayMoney(flight?.priceRange[1], "RUB", currency, quotes);
  const total = ticketMin && flightMin && ticketMin.currency === flightMin.currency
    ? { amount: ticketMin.amount + flightMin.amount, currency: ticketMin.currency }
    : null;
  const converted = (ticketMin && ticketMin.currency !== concert.currency) || (flightMin && flightMin.currency !== "RUB");

  const originCityName = getCityName(originCity, lang);

  const promoterListing = concert.id.startsWith("promo-park-") && concert.ticketUrl.includes("#rec");
  const ticketLabel = concert.soldOut ? "concert.sold_out" : promoterListing ? "concert.organizer_details" : "concert.buy_tickets";

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-5 sm:space-y-5 sm:py-7">
      <Link href={"/artist/" + encodeURIComponent(concert.artist.slug)} className="rp-button">
        ← {t("concert.all_concerts_by", lang)} {concert.artist.name}
      </Link>

      <header className="rp-panel rp-page-hero space-y-4 p-4 sm:p-7">
        <div className="flex items-start gap-4 sm:gap-5">
          {concert.artist.imageUrl ? (
            <Image src={concert.artist.imageUrl} alt="" width={112} height={112}
              className="size-20 shrink-0 rounded-2xl border border-white/10 object-cover sm:size-28" loading="eager" unoptimized />
          ) : (
            <div aria-hidden="true" className="grid size-20 shrink-0 place-items-center rounded-2xl bg-orange-500/10 text-3xl text-orange-700 sm:size-28 dark:text-orange-300">♪</div>
          )}
          <div className="min-w-0 wrap-anywhere">
            <h1 className="text-[clamp(1.8rem,5vw,3rem)] leading-tight font-bold tracking-[-0.045em]">{concert.artist.name}</h1>
            <p className="mt-1 text-sm font-medium sm:text-base">
              {dateFormatted}{concert.time ? `, ${concert.time.slice(0, 5)}` : ""}
            </p>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
              {concertLocation(concert, lang)}{concert.venue ? ` · ${concert.venue}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {concert.ticketUrl && (
            <a href={concert.ticketUrl} target="_blank" rel="noopener noreferrer"
              onClick={() => track("buy_tickets", { artist: concert.artist.name, city: concert.city, country: concert.countryCode })}
              className={concert.soldOut ? "rp-button" : "rp-focus inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-700 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-800 dark:bg-orange-400 dark:text-zinc-950 dark:hover:bg-orange-300"}>
              {t(ticketLabel, lang)}
            </a>
          )}
          <a href={getAviasalesUrl(originCity, concert.city, concert.date)} target="_blank" rel="noopener noreferrer"
            onClick={() => track("find_flights", { origin: originCity, city: concert.city, country: concert.countryCode })}
            className="rp-button">{t("concert.find_flights", lang)}</a>
        </div>
      </header>

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section className="rp-panel space-y-4 p-4 sm:p-5">
          <h2 className="text-lg font-semibold tracking-tight">{t("concert.your_trip", lang)}</h2>
          <div className="grid grid-cols-2 gap-3">
            <SearchableSelect label={t("filter.passport", lang)} options={passportOpts} value={passport}
              onChange={setPassport} searchPlaceholder={t("filter.find_passport", lang)} />
            <SearchableSelect label={t("filter.origin_city", lang)} options={cityOpts} value={originCity}
              onChange={setOriginCity} searchPlaceholder={t("filter.find_city", lang)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className={`min-w-0 rounded-xl border p-3 ${visaStyles[visa].box}`}>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">{t("concert.visa", lang)}</p>
              <p className={`mt-1 text-sm font-semibold ${visaStyles[visa].text}`}>{t(`visa.${visa}`, lang)}</p>
              {visaDets && (visa === "visa_free" || visa === "visa_on_arrival") && (
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">{visaDets}</p>
              )}
            </div>
            <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-950/60">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">{t("concert.flight", lang)}</p>
              <p className="mt-1 text-sm font-medium">
                {flight ? `${t(flight.direct ? "flight.direct_full" : "flight.connection_full", lang)}, ~${flight.flightTimeHours}${t("unit.h", lang)}`
                  : `${t("flight.no_data", lang)} ${originCityName}`}
              </p>
            </div>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {t(verifiedVisa ? "concert.visa_verified" : "concert.visa_updated", lang)} {verifiedVisa?.verified ?? VISA_LAST_UPDATED}.{" "}
            {verifiedVisa && (
              <>
                <a href={verifiedVisa.source} target="_blank" rel="noopener noreferrer"
                  className="rp-focus text-orange-700 underline underline-offset-2 dark:text-orange-300">{t("concert.visa_source", lang)}</a>{" · "}
              </>
            )}
            <a href="https://www.iatatravelcentre.com/" target="_blank" rel="noopener noreferrer"
              className="rp-focus text-orange-700 underline underline-offset-2 dark:text-orange-300">{t("concert.verify_entry", lang)}</a>
          </p>
        </section>

        <section className="rp-panel space-y-4 p-4 sm:p-5">
          <h2 className="text-lg font-semibold tracking-tight">{t("concert.budget", lang)}</h2>
          <dl className="space-y-3 text-sm">
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <dt className="text-zinc-600 dark:text-zinc-400">{t("concert.ticket", lang)}</dt>
              <dd className="text-right font-medium">{ticketMin ? formatPriceRange(ticketMin, ticketMax, lang) : t("concert.price_tbd", lang)}</dd>
            </div>
            {flightMin && (
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <dt className="text-zinc-600 dark:text-zinc-400">{t("concert.flight", lang)} ({originCityName} → {concert.city})</dt>
                <dd className="text-right font-medium">{formatPriceRange(flightMin, flightMax, lang)}</dd>
              </div>
            )}
            {total && (
              <div className="flex justify-between gap-3 border-t border-zinc-200 pt-3 font-semibold dark:border-zinc-700">
                <dt>{t("concert.total_from", lang)}</dt>
                <dd>{formatMoney(total, lang)}</dd>
              </div>
            )}
          </dl>
          {converted && quotes && (
            <a href="https://frankfurter.dev/" target="_blank" rel="noopener noreferrer"
              className="rp-focus inline-block text-xs text-zinc-600 underline underline-offset-2 dark:text-zinc-400">
              {t("concert.rates", lang)} · {formatConcertDate({ date: quotes.date }, lang, { day: "numeric", month: "short", year: "numeric" })}
            </a>
          )}
        </section>
      </div>
    </div>
  );
}
