"use client";

import { formatConcertDate } from "@/lib/dates";
import { countryLabel } from "@/lib/country-label";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { FeatureCollection, Feature, Geometry } from "geojson";
import type { Topology } from "topojson-specification";
import { getVisaStatus, isVisaFree } from "@/data/visas";
import { findFlightRoute } from "@/data/flights";
import { numericToAlpha2, WORLD_ATLAS_URL } from "@/lib/geo";
import SearchableSelect from "@/components/SearchableSelect";
import { FieldSkeleton } from "@/components/DetailPageSkeleton";
import { useSettings } from "@/components/SettingsContext";
import { t, pluralizeI18n } from "@/lib/i18n";
import { getPassportOptions } from "@/data/passports";
import { getCityOptions } from "@/data/cities";
import { compareArtistPopularity } from "@/data/topArtists";
import type { Concert, VisaStatus } from "@/types";

const MAP_W = 980;
const MAP_H = 500;

const visaColors: Record<VisaStatus, string> = {
  visa_free: "#10b981",      // emerald
  visa_on_arrival: "#84cc16", // lime
  eta: "#38bdf8",            // sky
  entry_restricted: "#a855f7", // purple
  unknown: "#52525b",       // zinc
  evisa: "#f59e0b",          // amber
  visa_required: "#ef4444",  // red
};

interface CountryStats {
  count: number;
  artists: string[];
}

type CountryFeature = Feature<Geometry, { name?: string }>;

export default function MapPage() {
  const { lang, passport, setPassport, originCity, setOriginCity } = useSettings();
  const [features, setFeatures] = useState<CountryFeature[]>([]);
  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [loading, setLoading] = useState(true);
  const [mapError, setMapError] = useState(false);
  const [catalogError, setCatalogError] = useState(false);
  const [visaFreeOnly, setVisaFreeOnly] = useState(false);
  const [directOnly, setDirectOnly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<{ id: string; a2: string; fallbackName: string; x: number; y: number } | null>(null);
  const [tf, setTf] = useState({ k: 1, x: 0, y: 0 });

  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const tfRef = useRef(tf);
  useEffect(() => { tfRef.current = tf; }, [tf]);
  const dragRef = useRef<{ startX: number; startY: number; tx: number; ty: number } | null>(null);
  const movedRef = useRef(false);

  const passportOpts = getPassportOptions(lang);
  const cityOpts = getCityOptions(lang);

  // Загружаем географию и концерты параллельно
  useEffect(() => {
    Promise.all([
      fetch(WORLD_ATLAS_URL)
        .then((res) => {
          if (!res.ok) throw new Error("Could not load map");
          return res.json();
        })
        .then((topo: Topology) => {
          const fc = feature(topo, topo.objects.countries) as unknown as FeatureCollection<Geometry, { name?: string }>;
          setFeatures(fc.features.filter((f) => Number(f.id) !== 10));
        })
        .catch(() => setMapError(true)),
      fetch("/api/concerts")
        .then(async (res) => {
          if (!res.ok) throw new Error("Could not load concerts");
          setConcerts(await res.json() as Concert[]);
        })
        .catch(() => setCatalogError(true)),
    ])
      .finally(() => setLoading(false));
  }, []);

  const projection = useMemo(
    () => geoNaturalEarth1().fitExtent([[2, 2], [MAP_W - 2, MAP_H - 2]], { type: "Sphere" }),
    [],
  );
  const path = useMemo(() => geoPath(projection), [projection]);

  // Концерты с учётом фильтров «без визы» и «прямые рейсы»
  const visibleConcerts = useMemo(() => {
    return concerts.filter((c) => {
      if (visaFreeOnly && !isVisaFree(getVisaStatus(c.countryCode, passport))) return false;
      if (directOnly) {
        const f = findFlightRoute(originCity, c.city);
        if (!f || !f.direct) return false;
      }
      return true;
    });
  }, [concerts, visaFreeOnly, directOnly, passport, originCity]);

  // Статистика по странам: количество концертов + ближайшие артисты
  const activeStats = useMemo(() => {
    const map = new Map<string, CountryStats>();
    const sorted = [...visibleConcerts].sort((a, b) => a.date.localeCompare(b.date));
    for (const c of sorted) {
      if (!c.countryCode) continue;
      let stats = map.get(c.countryCode);
      if (!stats) {
        stats = { count: 0, artists: [] };
        map.set(c.countryCode, stats);
      }
      stats.count++;
      if (!stats.artists.includes(c.artist.name)) {
        stats.artists.push(c.artist.name);
      }
    }
    return map;
  }, [visibleConcerts]);

  // Концерты выбранной страны, сгруппированные по артистам, отсортированные по популярности
  const selectedGroups = useMemo(() => {
    if (!selected) return [];
    const inCountry = visibleConcerts
      .filter((c) => c.countryCode === selected)
      .sort((a, b) => a.date.localeCompare(b.date));
    const map = new Map<string, { name: string; slug: string; imageUrl: string; concerts: Concert[] }>();
    for (const c of inCountry) {
      let g = map.get(c.artist.slug);
      if (!g) { g = { name: c.artist.name, slug: c.artist.slug, imageUrl: c.artist.imageUrl, concerts: [] }; map.set(c.artist.slug, g); }
      g.concerts.push(c);
    }
    return Array.from(map.values()).sort((a, b) =>
      compareArtistPopularity(a.slug, b.slug)
      || a.concerts[0].date.localeCompare(b.concerts[0].date)
      || a.name.localeCompare(b.name, lang),
    );
  }, [visibleConcerts, selected, lang]);

  // Зум колёсиком (non-passive, чтобы блокировать скролл страницы)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * MAP_W;
      const py = ((e.clientY - rect.top) / rect.height) * MAP_H;
      const { k, x, y } = tfRef.current;
      const factor = e.deltaY < 0 ? 1.25 : 0.8;
      const nk = Math.min(12, Math.max(1, k * factor));
      const nx = px - ((px - x) * nk) / k;
      const ny = py - ((py - y) * nk) / k;
      setTf(nk === 1 ? { k: 1, x: 0, y: 0 } : { k: nk, x: nx, y: ny });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const { x, y } = tfRef.current;
    dragRef.current = { startX: e.clientX, startY: e.clientY, tx: x, ty: y };
    movedRef.current = false;
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const dx = ((e.clientX - drag.startX) / rect.width) * MAP_W;
    const dy = ((e.clientY - drag.startY) / rect.height) * MAP_H;
    if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 4) movedRef.current = true;
    setTf({ k: tfRef.current.k, x: drag.tx + dx, y: drag.ty + dy });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleHover = (e: React.MouseEvent, id: string, a2: string, fallbackName: string) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setHovered({
      id, a2, fallbackName,
      x: Math.min(e.clientX - rect.left + 12, rect.width - 230),
      y: Math.min(e.clientY - rect.top + 12, rect.height - 120),
    });
  };

  const selectCountry = (code: string, country?: CountryFeature) => {
    if (!activeStats.has(code)) return;
    if (country) {
      const [[x0, y0], [x1, y1]] = path.bounds(country);
      const w = Math.max(x1 - x0, 1);
      const h = Math.max(y1 - y0, 1);
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const k = Math.max(1, Math.min(8, 0.55 * Math.min(MAP_W / w, MAP_H / h)));
      setTf({ k, x: MAP_W / 2 - cx * k, y: MAP_H / 2 - cy * k });
    }
    setSelected(code);
    setHovered(null);
    requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panelRef.current?.focus({ preventScroll: true });
      panelRef.current?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "nearest" });
    });
  };

  const zoomBy = (factor: number) => {
    const { k, x, y } = tfRef.current;
    const nk = Math.min(12, Math.max(1, k * factor));
    if (nk === 1) { setTf({ k: 1, x: 0, y: 0 }); return; }
    const cx = MAP_W / 2;
    const cy = MAP_H / 2;
    setTf({ k: nk, x: cx - ((cx - x) * nk) / k, y: cy - ((cy - y) * nk) / k });
  };

  const resetView = () => { setTf({ k: 1, x: 0, y: 0 }); setSelected(null); };

  const hoveredStats = hovered?.a2 ? activeStats.get(hovered.a2) : null;
  const hoveredVisa = hovered?.a2 ? getVisaStatus(hovered.a2, passport) : null;
  const selectedName = selected ? countryLabel(selected, lang, selected) : "";

  const countryOptions = [
    { value: "", label: t("filter.all_countries", lang) },
    ...[...new Set([...activeStats.keys(), ...(selected ? [selected] : [])])]
      .map((code) => ({ value: code, label: countryLabel(code, lang, code) }))
      .sort((a, b) => a.label.localeCompare(b.label, lang)),
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:space-y-5 sm:py-7">
      <Link href="/" className="rp-button">{t("nav.back_home", lang)}</Link>

      <header className="rp-panel rp-page-hero space-y-4 p-4 sm:p-7">
        <div>
          <h1 className="text-[clamp(1.8rem,5vw,3rem)] leading-tight font-bold tracking-[-0.045em]">{t("map.title", lang)}</h1>
          <p className="mt-1.5 max-w-xl text-sm text-zinc-600 dark:text-zinc-300">{t("map.subtitle", lang)}</p>
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <SearchableSelect label={t("filter.passport", lang)} options={passportOpts} value={passport}
              onChange={setPassport} searchPlaceholder={t("filter.find_passport", lang)} />
            <SearchableSelect label={t("filter.origin_city", lang)} options={cityOpts} value={originCity}
              onChange={setOriginCity} searchPlaceholder={t("filter.find_city", lang)} />
            <div className="col-span-2 min-w-0 sm:col-span-1">
              {loading ? <FieldSkeleton label={t("filter.country", lang)} /> : (
                <SearchableSelect label={t("filter.country", lang)} options={countryOptions} value={selected ?? ""}
                  onChange={(code) => {
                    if (!code) resetView();
                    else selectCountry(code, features.find((feature) => numericToAlpha2[Number(feature.id)] === code));
                  }}
                  searchPlaceholder={t("filter.find_country", lang)} />
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rp-visa-chip" aria-pressed={visaFreeOnly}
              onClick={() => setVisaFreeOnly(!visaFreeOnly)}>{t("filter.visa_free", lang)}</button>
            <button type="button" className="rp-chip" aria-pressed={directOnly}
              onClick={() => setDirectOnly(!directOnly)}>{t("filter.direct_flights", lang)}</button>
          </div>
        </div>
      </header>

      {catalogError && <p role="status" className="text-sm text-zinc-500">{t("empty.catalog_unavailable", lang)}</p>}
      {loading && <p role="status" className="sr-only">{t("loading.map", lang)}</p>}

      {/* Карта */}
      <div
        ref={containerRef}
        aria-busy={loading}
        className="rp-panel relative select-none overflow-hidden"
      >
        {loading ? (
          <div aria-hidden="true" className="skeleton block w-full" style={{ aspectRatio: `${MAP_W}/${MAP_H}` }} />
        ) : mapError ? (
          <p role="status" className="px-5 py-10 text-center text-sm text-zinc-600 dark:text-zinc-300">{t("map.unavailable", lang)}</p>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            className="block h-auto w-full cursor-grab touch-none active:cursor-grabbing"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => { handlePointerUp(); setHovered(null); }}
          >
            <g transform={`translate(${tf.x},${tf.y}) scale(${tf.k})`}>
              {features.map((f, i) => {
                const fid = `${f.id}-${i}`;
                const a2 = numericToAlpha2[Number(f.id)] ?? "";
                const stats = a2 ? activeStats.get(a2) : undefined;
                const isHome = !!a2 && a2 === passport;
                const isHovered = hovered?.id === fid;
                const isSelected = !!a2 && a2 === selected;
                const dimmed = visaFreeOnly && !!a2 && !isVisaFree(getVisaStatus(a2, passport));
                const name = f.properties?.name ?? a2 ?? "";
                const d = path(f) ?? "";
                const fill = isHome ? "#71717a" : a2 ? visaColors[getVisaStatus(a2, passport)] : "#52525b";
                const opacity = isHome ? 0.5 : dimmed ? 0.07 : isSelected ? 1 : isHovered ? 0.95 : stats ? 0.82 : a2 ? 0.18 : 0.1;
                return (
                  <path
                    key={fid}
                    d={d}
                    fill={fill}
                    fillOpacity={opacity}
                    strokeWidth={(isSelected ? 1.4 : 0.5) / tf.k}
                    className={`${isSelected ? "stroke-zinc-900 dark:stroke-white" : "stroke-white dark:stroke-zinc-950"} transition-[fill-opacity] duration-100 ${stats ? "cursor-pointer" : ""}`}
                    onMouseMove={(e) => handleHover(e, fid, a2, name)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => { if (movedRef.current) return; selectCountry(a2, f); }}
                  />
                );
              })}

              {/* Количество концертов */}
              {features.map((f, i) => {
                const a2 = numericToAlpha2[Number(f.id)];
                const stats = a2 ? activeStats.get(a2) : undefined;
                if (!stats) return null;
                const [cx, cy] = path.centroid(f);
                if (!isFinite(cx) || !isFinite(cy)) return null;
                const r = 9 / tf.k;
                return (
                  <g key={`badge-${f.id}-${i}`} pointerEvents="none">
                    <circle cx={cx} cy={cy} r={r} className="fill-zinc-900 dark:fill-zinc-100" fillOpacity={0.9} />
                    <text
                      x={cx} y={cy} textAnchor="middle" dominantBaseline="central"
                      fontSize={stats.count > 99 ? 7 / tf.k : 9 / tf.k} fontWeight={600}
                      className="fill-white dark:fill-zinc-900"
                    >
                      {stats.count}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* Подсказка про клик */}
        {!loading && !selected && (
          <div className="absolute top-3 left-3 text-xs text-zinc-500 dark:text-zinc-400 bg-white/80 dark:bg-zinc-800/80 backdrop-blur rounded-lg px-2.5 py-1 pointer-events-none">
            {t("map.click_hint", lang)}
          </div>
        )}

        {/* Тултип */}
        {hovered && (
          <div
            className="absolute z-10 w-56 bg-white dark:bg-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-lg p-3 pointer-events-none"
            style={{ left: hovered.x, top: hovered.y }}
          >
            <p className="font-semibold text-sm">{countryLabel(hovered.a2, lang, hovered.fallbackName)}</p>
            {hoveredVisa && (
              <p className="text-xs mt-0.5" style={{ color: visaColors[hoveredVisa] }}>
                {t(`visa.${hoveredVisa}` as Parameters<typeof t>[0], lang)}
              </p>
            )}
            {hoveredStats ? (
              <>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
                  {hoveredStats.count}{" "}
                  {pluralizeI18n(hoveredStats.count, lang, "концерт", "концерта", "концертов", "concert", "concerts")}
                  {" · "}{t("map.soon", lang)}:
                </p>
                <p className="text-xs mt-0.5 leading-relaxed">
                  {hoveredStats.artists.slice(0, 6).join(", ")}
                  {hoveredStats.artists.length > 6 && ` +${hoveredStats.artists.length - 6}`}
                </p>
              </>
            ) : (
              <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1.5">{t("map.no_concerts", lang)}</p>
            )}
          </div>
        )}

        </div>

      {loading ? (
        <div aria-hidden="true" className="flex justify-end gap-2">
          <div className="skeleton size-11 rounded-xl" />
          <div className="skeleton size-11 rounded-xl" />
        </div>
      ) : !mapError && (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" aria-label={t("map.zoom_in", lang)} onClick={() => zoomBy(1.5)}
            className="rp-button min-w-11 px-2 text-base">+</button>
          <button type="button" aria-label={t("map.zoom_out", lang)} onClick={() => zoomBy(1 / 1.5)}
            className="rp-button min-w-11 px-2 text-base">−</button>
          {(tf.k > 1 || selected) && (
            <button type="button" onClick={resetView} className="rp-button">{t("map.reset", lang)}</button>
          )}
        </div>
      )}

      {/* Легенда под картой */}
      <div className="rp-panel flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-xs">
        {(Object.keys(visaColors) as VisaStatus[]).map((status) => (
          <span key={status} className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm inline-block" style={{ backgroundColor: visaColors[status] }} />
            {t(`visa.${status}` as Parameters<typeof t>[0], lang)}
          </span>
        ))}
        <span className="text-zinc-400 dark:text-zinc-500 ml-auto hidden sm:inline">{t("map.hint", lang)}</span>
      </div>

      {/* Список концертов выбранной страны */}
      {selected && (
        <div ref={panelRef} tabIndex={-1} aria-labelledby="map-country-heading" className="rp-focus rp-panel space-y-4 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 id="map-country-heading" className="text-lg font-semibold tracking-tight">
              {t("map.concerts_in", lang)} {selectedName}
              <span className="text-zinc-500 font-normal text-sm ml-2">
                ({selectedGroups.reduce((s, g) => s + g.concerts.length, 0)})
              </span>
            </h2>
            <button type="button" onClick={resetView} className="rp-button shrink-0">
              {t("map.close", lang)} ✕
            </button>
          </div>

          {selectedGroups.length === 0 ? (
            <p className="text-sm text-zinc-400 dark:text-zinc-500">{t("map.no_concerts", lang)}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {selectedGroups.map((g) => {
                const preview = g.concerts.slice(0, 3);
                const remaining = g.concerts.length - preview.length;
                return (
                  <div key={g.slug} className="bg-white dark:bg-zinc-800/50 rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
                    <a href={`/artist/${g.slug}`} className="rp-focus group flex min-h-11 items-center gap-2.5 rounded-lg">
                      {g.imageUrl ? (
                        <Image src={g.imageUrl} alt={g.name} width={40} height={40}
                          className="w-10 h-10 rounded-lg object-cover flex-shrink-0" unoptimized />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-zinc-200 dark:bg-zinc-700 flex-shrink-0 flex items-center justify-center text-zinc-400 dark:text-zinc-500">♪</div>
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate group-hover:text-orange-500 transition-colors">{g.name}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {g.concerts.length} {pluralizeI18n(g.concerts.length, lang, "концерт", "концерта", "концертов", "concert", "concerts")}
                        </p>
                      </div>
                    </a>
                    <div className="mt-2 space-y-1">
                      {preview.map((c) => (
                        <a key={c.id} href={`/concert/${c.id}`} className="rp-focus flex min-h-9 items-center justify-between gap-2 rounded-lg text-sm text-zinc-600 transition-colors hover:text-orange-700 dark:text-zinc-300 dark:hover:text-orange-300">
                          <span className="truncate">{c.city}</span>
                          <span className="flex-shrink-0">
                            {formatConcertDate(c, lang)}
                          </span>
                        </a>
                      ))}
                    </div>
                    {remaining > 0 && (
                      <a href={`/artist/${g.slug}`} className="block mt-1.5 text-[11px] text-orange-500 dark:text-orange-400 hover:text-orange-600 transition-colors">
                        {t("nav.more", lang)} {remaining} {pluralizeI18n(remaining, lang, "концерт", "концерта", "концертов", "concert", "concerts")} →
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
