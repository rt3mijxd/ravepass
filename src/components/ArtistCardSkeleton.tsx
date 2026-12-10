export default function ArtistCardSkeleton() {
  return (
    <article aria-hidden="true" className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="artist-cover relative flex min-h-36 flex-col justify-end gap-2 p-4">
        <div className="absolute top-3 right-3"><div className="skeleton size-8 rounded-[10px]" /></div>
        <div className="skeleton h-5 w-2/3 rounded" />
        <div className="skeleton h-3 w-1/3 rounded" />
      </div>
      <div className="flex-1 divide-y divide-zinc-100 px-3 py-1 dark:divide-zinc-800">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="flex min-h-16 items-center gap-3 px-2 py-2">
            <div className="skeleton h-3 w-[4.25rem] shrink-0 rounded" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="skeleton h-3.5 w-4/5 rounded" />
              <div className="skeleton h-3 w-3/5 rounded" />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <div className="skeleton h-4 w-16 rounded-full" />
              <div className="skeleton h-4 w-12 rounded-full" />
            </div>
          </div>
        ))}
      </div>
      <div className="flex min-h-9 items-center justify-center border-t border-zinc-200 dark:border-zinc-800">
        <div className="skeleton h-3 w-24 rounded" />
      </div>
    </article>
  );
}
