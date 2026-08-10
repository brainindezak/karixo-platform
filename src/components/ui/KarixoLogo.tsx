// ─── KARIXO BRAND MARK (final completion) ──────────────────────────────────
// A proper, self-contained brand element: the KARIXO spark mark + wordmark.
// Used on entry points (login / register / landing) where the previous
// static image asset was missing. RTL-aware and theme-consistent.

export function KarixoLogo({
  size = 40,
  withWordmark = true,
  className = "",
}: {
  size?: number;
  withWordmark?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_4px_14px_rgba(99,102,241,0.45)]"
      >
        <defs>
          <linearGradient id="karixo-mark" x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
            <stop stopColor="#818cf8" />
            <stop offset="1" stopColor="#4f46e5" />
          </linearGradient>
        </defs>
        {/* Spark mark — the KARIXO identity glyph */}
        <path
          d="M24 4 L28.6 15.2 L40 12 L31.4 21.4 L42 27.4 L30 27 L32.8 40 L24 31.6 L15.2 40 L18 27 L6 27.4 L16.6 21.4 L8 12 L19.4 15.2 Z"
          fill="url(#karixo-mark)"
        />
        <circle cx="24" cy="23" r="6.5" fill="#0b0b10" />
        <circle cx="24" cy="23" r="3.2" fill="url(#karixo-mark)" />
      </svg>
      {withWordmark && (
        <span className="flex flex-col leading-none">
          <span className="font-black text-2xl tracking-tight text-text">
            کاریکسو
          </span>
          {size >= 40 && (
            <span className="text-[10px] font-medium text-text-faint mt-1">
              بازار هوشمند خدمات
            </span>
          )}
        </span>
      )}
    </span>
  );
}
