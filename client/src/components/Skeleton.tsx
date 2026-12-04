export function Skeleton() {
  return (
    <div className="tl-shell" aria-busy="true" aria-label="Loading vault">
      <div className="tl-panel px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="skeleton h-11 w-11 rounded-xl" />
          <div className="flex-1 space-y-1.5">
            <div className="skeleton h-3 w-32" />
            <div className="skeleton h-2 w-24" />
          </div>
          <div className="skeleton h-8 w-10" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1">
          <div className="skeleton h-6" />
          <div className="skeleton h-6" />
          <div className="skeleton h-6" />
        </div>
        <div className="skeleton mt-2 h-8 w-full" />
      </div>

      <div className="tl-panel px-3 py-2.5">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton mt-2 h-4 w-40" />
        <div className="skeleton mt-1 h-2 w-52" />
      </div>

      <div className="tl-panel px-3 py-2.5">
        <div className="skeleton h-2 w-28" />
        <div className="mt-2 grid grid-cols-6 gap-1">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="skeleton h-2" />
          ))}
        </div>
      </div>

      <div className="tl-panel p-1.5">
        <div className="tl-grid">
          {Array.from({ length: 25 }, (_, index) => (
            <div key={index} className="skeleton aspect-square" />
          ))}
        </div>
      </div>

      <div className="tl-panel px-3 py-2">
        <div className="skeleton h-2 w-40" />
      </div>
      <div className="tl-panel grid grid-cols-3 gap-1 p-2">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="skeleton h-7" />
        ))}
      </div>
    </div>
  );
}
