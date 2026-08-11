import Image from "next/image";

// ─── KARIXO BRAND LOGO (official asset) ──────────────────────────────────
// Centralized KARIXO brand component.
// Uses the official 3D KARIXO logo asset from /public/brand/logo.
// Used across login / register / landing / hero sections.
// RTL-aware and theme-consistent.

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
    <span
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
    >
      <Image
        src="/brand/logo/karixo-logo.png"
        alt="KARIXO"
        width={size}
        height={size}
        priority
        className="
          shrink-0
          object-contain
          drop-shadow-[0_4px_14px_rgba(0,180,255,0.45)]
        "
      />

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