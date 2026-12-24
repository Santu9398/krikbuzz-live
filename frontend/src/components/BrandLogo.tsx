export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="34"
        height="34"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="16" fill="#111D30" stroke="#10B981" strokeWidth="2.5" />
        <rect x="20" y="16" width="4" height="30" rx="2" fill="#F8FAFC" />
        <rect x="30" y="16" width="4" height="30" rx="2" fill="#F8FAFC" />
        <rect x="40" y="16" width="4" height="30" rx="2" fill="#F8FAFC" />
        <rect x="18" y="13" width="13" height="3.5" rx="1.75" fill="#FBBF24" />
        <rect x="33" y="13" width="13" height="3.5" rx="1.75" fill="#FBBF24" />
        <circle cx="46" cy="43" r="7.5" fill="#EF4444" stroke="#F8FAFC" strokeWidth="2" />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <div className="flex items-center gap-1.5 font-bold tracking-tight text-[#F8FAFC] text-base sm:text-lg">
            <span>Krikbuzz</span>
            <span className="text-[#10B981]">Live</span>
          </div>
          <p className="hidden sm:block text-[10px] uppercase tracking-widest text-[#94A3B8]">
            AI Match Centre
          </p>
        </div>
      )}
    </div>
  );
}
