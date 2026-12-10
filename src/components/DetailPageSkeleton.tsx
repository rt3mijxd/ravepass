import DetailPageLayout from "@/components/DetailPageLayout";
import { t, type Lang } from "@/lib/i18n";

export function FieldSkeleton({ label }: { label: string }) {
  return (
    <div aria-hidden="true" className="min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</span>
      <div className="skeleton h-11 rounded-xl" />
    </div>
  );
}

function TripFieldsSkeleton({ lang }: { lang: Lang }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <FieldSkeleton label={t("filter.passport", lang)} />
      <FieldSkeleton label={t("filter.origin_city", lang)} />
    </div>
  );
}

function ArtistRowsSkeleton({ lang }: { lang: Lang }) {
  return (
    <section className="min-w-0 space-y-3">
      <div className="rp-panel space-y-3 p-4">
        <TripFieldsSkeleton lang={lang} />
        <div className="flex flex-wrap gap-2">
          {[t("section.all_concerts", lang) + " 00", t("filter.visa_free", lang) + " 00", t("filter.direct_flights", lang)]
            .map((label) => (
              <span key={label} className="rp-button skeleton"><span className="invisible">{label}</span></span>
            ))}
        </div>
      </div>
      <div className="flex min-h-8 items-center justify-between gap-2 px-1 pt-1">
        <div className="skeleton h-5 w-28 rounded" />
        <div className="skeleton h-3.5 w-24 rounded" />
      </div>
      {[0, 1, 2].map((row) => (
        <div key={row} className="rp-panel flex flex-wrap items-start justify-between gap-3 p-4 sm:flex-nowrap">
          <div className="flex min-h-16 w-40 max-w-56 grow flex-col justify-center gap-2">
            <div className="skeleton h-4 w-4/5 rounded" />
            <div className="skeleton h-3 w-36 rounded" />
            <div className="skeleton h-3 w-2/3 rounded" />
          </div>
          <div className="skeleton h-5 w-24 shrink-0 rounded-full" />
        </div>
      ))}
    </section>
  );
}

export function ArtistPageSkeleton({ lang }: { lang: Lang }) {
  return (
    <DetailPageLayout kind="artist" loadingLabel={t("loading.artist", lang)}
      back={<span className="rp-button skeleton"><span className="invisible">{t("nav.back_all", lang)}</span></span>}
      hero={
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4 sm:gap-5">
            <div className="skeleton size-20 shrink-0 rounded-2xl sm:size-28" />
            <div className="w-32 max-w-[42vw] space-y-2 sm:w-52">
              <div className="skeleton h-7 w-4/5 rounded sm:h-10" />
              <div className="skeleton h-3.5 w-full rounded" />
            </div>
          </div>
          <span className="rp-button skeleton">
            <span className="size-4" />
            <span className="invisible">{t("subscribe.button_short", lang)}</span>
          </span>
        </div>
      }
      aside={
        <aside className="rp-panel space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="skeleton h-4 w-32 rounded" />
            <div className="skeleton h-3 w-12 rounded" />
          </div>
          <div className="skeleton aspect-[2/1] max-h-40 w-full rounded-lg" />
          <div className="flex gap-2">
            <div className="skeleton h-6 w-16 rounded-full" />
            <div className="skeleton h-6 w-20 rounded-full" />
          </div>
        </aside>
      }>
      <ArtistRowsSkeleton lang={lang} />
    </DetailPageLayout>
  );
}

export function ConcertPageSkeleton({ lang }: { lang: Lang }) {
  return (
    <DetailPageLayout kind="concert" loadingLabel={t("loading.concert", lang)}
      back={<span className="skeleton block h-11 w-52 max-w-full rounded-xl" />}
      hero={
        <div className="space-y-4">
          <div className="flex items-start gap-4 sm:gap-5">
            <div className="skeleton size-20 shrink-0 rounded-2xl sm:size-28" />
            <div className="w-56 min-w-0 space-y-2 pt-1">
              <div className="skeleton h-8 w-2/3 rounded sm:h-10" />
              <div className="skeleton h-4 w-full rounded" />
              <div className="skeleton h-3.5 w-4/5 rounded" />
              <div className="skeleton h-3.5 w-2/5 rounded sm:hidden" />
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <span className="rp-button skeleton"><span className="invisible">{t("concert.buy_tickets", lang)}</span></span>
            <span className="rp-button skeleton"><span className="invisible">{t("concert.find_flights", lang)}</span></span>
          </div>
        </div>
      }
      aside={
        <section className="rp-panel space-y-4 p-4 sm:p-5">
          <h2 className="text-lg font-semibold tracking-tight">{t("concert.budget", lang)}</h2>
          {[0, 1].map((row) => (
            <div key={row} className="flex min-h-5 items-center justify-between gap-3">
              <div className="skeleton h-3.5 w-28 rounded" />
              <div className="skeleton h-3.5 w-20 rounded" />
            </div>
          ))}
          <div className="skeleton h-3.5 w-3/4 rounded" />
        </section>
      }>
      <section className="rp-panel space-y-4 p-4 sm:p-5">
        <h2 className="text-lg font-semibold tracking-tight">{t("concert.your_trip", lang)}</h2>
        <TripFieldsSkeleton lang={lang} />
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((tile) => (
            <div key={tile} className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
              <div className="skeleton mb-2 h-3 w-2/3 rounded" />
              <div className="skeleton h-4 w-4/5 rounded" />
              {tile === 0 && <div className="skeleton mt-2 h-3.5 w-1/3 rounded" />}
            </div>
          ))}
        </div>
        <div className="space-y-1">
          <div className="skeleton h-3 w-4/5 rounded" />
          <div className="skeleton h-3 w-2/5 rounded sm:hidden" />
        </div>
      </section>
    </DetailPageLayout>
  );
}
