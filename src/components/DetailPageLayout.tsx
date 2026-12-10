import type { ReactNode } from "react";

export default function DetailPageLayout({
  kind,
  back,
  hero,
  children,
  aside,
  loadingLabel,
}: {
  kind: "artist" | "concert";
  back: ReactNode;
  hero: ReactNode;
  children: ReactNode;
  aside: ReactNode;
  loadingLabel?: string;
}) {
  const artist = kind === "artist";

  return (
    <div className={`mx-auto px-4 py-5 sm:py-7 ${artist ? "max-w-6xl" : "max-w-5xl"}`}>
      {loadingLabel && <p role="status" className="sr-only">{loadingLabel}</p>}
      <div aria-busy={loadingLabel ? true : undefined} aria-hidden={loadingLabel ? true : undefined}
        className="space-y-4 sm:space-y-5">
        {back}
        <header className="rp-panel rp-page-hero p-4 sm:p-7">{hero}</header>
        <div className={`grid items-start gap-4 ${artist
          ? "lg:grid-cols-[minmax(0,1fr)_minmax(265px,320px)]"
          : "md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"}`}>
          {children}
          {aside}
        </div>
      </div>
    </div>
  );
}
