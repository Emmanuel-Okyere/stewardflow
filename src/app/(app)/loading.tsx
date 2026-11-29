/** Shown instantly while any page inside the app loads */
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="mb-6 h-8 w-56 rounded-lg bg-line" />
      <div className="card space-y-4 p-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="h-10 w-10 rounded-xl bg-line" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-2/5 rounded bg-line" />
              <div className="h-3 w-1/4 rounded bg-line/70" />
            </div>
            <div className="h-6 w-20 rounded-full bg-line/70" />
          </div>
        ))}
      </div>
    </div>
  );
}
