import { ImageResponse } from "next/og";
import { OG_FONT_FAMILY, loadOgFonts } from "@/core/og/fonts";
import { OG_SIZE } from "@/core/og/brandShareImage";
import { getSitemapSpecialists } from "@/services/search/specialistSearch";

export const runtime = "nodejs";
export const alt = "متخصصین احراز هویت شده کاریکسو";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function SpecialistsOpenGraphImage() {
  let count = 0;
  try {
    const specialists = await getSitemapSpecialists({ limit: 1000 });
    count = specialists.length;
  } catch {
    // ignore — render a generic card
  }
  const fonts = await loadOgFonts();
  return new ImageResponse(
    <div
      style={{
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#050507",
        backgroundImage:
          "radial-gradient(circle at 50% 30%, rgba(37, 99, 235, 0.4), transparent 70%), radial-gradient(circle at 80% 80%, rgba(14, 165, 233, 0.25), transparent 50%)",
        color: "#ffffff",
        fontFamily: OG_FONT_FAMILY,
        direction: "rtl",
        padding: 60,
        textAlign: "center",
      }}
    >
      <div
        style={{
          padding: "10px 24px",
          borderRadius: 9999,
          backgroundColor: "rgba(16, 185, 129, 0.15)",
          border: "1px solid rgba(16, 185, 129, 0.4)",
          color: "#6ee7b7",
          fontSize: 24,
          fontWeight: 700,
          marginBottom: 24,
          display: "flex",
        }}
      >
        {`${count > 0 ? count.toLocaleString("fa-IR") + " متخصص " : "متخصصان"} احراز هویت شده`}
      </div>
      <div
        style={{
          fontSize: 80,
          fontWeight: 900,
          letterSpacing: -1,
          marginBottom: 24,
          color: "#ffffff",
        }}
      >
        فهرست متخصصین کاریکسو
      </div>
      <div
        style={{
          fontSize: 30,
          color: "#a1a1aa",
          maxWidth: 950,
          lineHeight: 1.5,
          marginBottom: 36,
        }}
      >
        جستجو بر اساس مهارت، استان، شهر، امتیاز، تجربه و قیمت در ۳۱ استان ایران
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 24,
          fontSize: 22,
          color: "#38bdf8",
          fontWeight: 700,
        }}
      >
        <span>پرداخت محافظت‌شده</span>
        <span style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#38bdf8" }} />
        <span>قرارداد شفاف</span>
        <span style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#38bdf8" }} />
        <span>کاریکسو</span>
      </div>
    </div>,
    { ...OG_SIZE, fonts }
  );
}
