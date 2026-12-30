import { ImageResponse } from "next/og";
import { guideFor } from "@/services/seo/articles";
import { OG_FONT_FAMILY, loadOgFonts } from "@/core/og/fonts";
import { OG_SIZE } from "@/core/og/brandShareImage";

export const runtime = "nodejs";
export const alt = "راهنمای خدمات کاریکسو";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function GuideOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = guideFor(slug);
  const title = guide?.title ?? "راهنمای خدمات کاریکسو";
  const fontSize = title.length > 48 ? 40 : title.length > 30 ? 52 : 62;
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
          "radial-gradient(circle at 50% 30%, rgba(37, 99, 235, 0.4), transparent 70%), radial-gradient(circle at 80% 80%, rgba(14, 165, 235, 0.25), transparent 50%)",
        color: "#ffffff",
        fontFamily: OG_FONT_FAMILY,
        direction: "rtl",
        padding: 60,
        textAlign: "center",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          marginBottom: 28,
          padding: "10px 24px",
          borderRadius: 9999,
          backgroundColor: "rgba(37, 99, 235, 0.2)",
          border: "1px solid rgba(37, 99, 235, 0.4)",
          color: "#60a5fa",
          fontSize: 24,
          fontWeight: 700,
        }}
      >
        راهنمای کاریکسو
      </div>

      <div
        style={{
          display: "flex",
          fontSize,
          fontWeight: 900,
          letterSpacing: -1,
          marginBottom: 36,
          color: "#ffffff",
          maxWidth: 1000,
          lineHeight: 1.45,
          textAlign: "center",
        }}
      >
        {title}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 24,
          fontSize: 22,
          color: "#a1a1aa",
        }}
      >
        <span>کاریکسو</span>
        <span style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#38bdf8" }} />
        <span>karixo.ir</span>
      </div>
    </div>,
    { ...OG_SIZE, fonts }
  );
}
