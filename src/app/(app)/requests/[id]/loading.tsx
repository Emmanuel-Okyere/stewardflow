/** Request page skeleton: appears the moment a request is clicked */
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading request">
      <div className="mb-2 h-4 w-20 rounded bg-line" />
      <div className="mb-2 h-8 w-80 max-w-full rounded-lg bg-line" />
      <div className="mb-6 h-4 w-48 rounded bg-line/70" />
      <div className="card mb-6 flex justify-between gap-4 p-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-line" />
            <div className="h-3 w-24 rounded bg-line/70" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="card h-64 p-6">
          <div className="h-6 w-40 rounded bg-line" />
          <div className="mt-6 grid grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-10 rounded bg-line/60" />)}
          </div>
        </div>
        <div className="card h-64" />
      </div>
    </div>
  );
}
