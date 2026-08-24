import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "کاریکسو | بازار آنلاین و امن خدمات در ایران";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function TwitterImage() {
  return new ImageResponse(
    (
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
            "radial-gradient(circle at 50% 30%, rgba(37, 99, 235, 0.35), transparent 70%)",
          color: "#ffffff",
          fontFamily: "system-ui, sans-serif",
          direction: "rtl",
          padding: "60px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontSize: "68px",
            fontWeight: "900",
            marginBottom: "20px",
            color: "#ffffff",
          }}
        >
          کاریکسو — KARIXO
        </div>

        <div
          style={{
            fontSize: "28px",
            color: "#a1a1aa",
            maxWidth: "850px",
            lineHeight: "1.5",
          }}
        >
          بازار آنلاین خدمات تخصصی در سراسر ایران با پرداخت محافظت‌شده و قرارداد شفاف
        </div>
      </div>
    ),
    { ...size }
  );
}
