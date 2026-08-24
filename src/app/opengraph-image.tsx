import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "کاریکسو | بازار آنلاین و امن خدمات در ایران";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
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
            "radial-gradient(circle at 50% 30%, rgba(37, 99, 235, 0.35), transparent 70%), radial-gradient(circle at 80% 80%, rgba(14, 165, 233, 0.2), transparent 50%)",
          color: "#ffffff",
          fontFamily: "system-ui, sans-serif",
          direction: "rtl",
          padding: "60px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            marginBottom: "24px",
            padding: "10px 24px",
            borderRadius: "9999px",
            backgroundColor: "rgba(37, 99, 235, 0.2)",
            border: "1px solid rgba(37, 99, 235, 0.4)",
            color: "#60a5fa",
            fontSize: "24px",
            fontWeight: "bold",
          }}
        >
          ✦ پلتفرم هوشمند خدمات تخصصی ایران
        </div>

        <div
          style={{
            fontSize: "72px",
            fontWeight: "900",
            letterSpacing: "-2px",
            marginBottom: "20px",
            color: "#ffffff",
          }}
        >
          کاریکسو — KARIXO
        </div>

        <div
          style={{
            fontSize: "30px",
            color: "#a1a1aa",
            maxWidth: "900px",
            lineHeight: "1.5",
            marginBottom: "40px",
          }}
        >
          ارتباط امن کارفرمایان با متخصصین احراز هویت شده؛ پرداخت و تسویه شفاف و قابل پیگیری
        </div>

        <div
          style={{
            display: "flex",
            gap: "30px",
            fontSize: "20px",
            color: "#38bdf8",
            fontWeight: "bold",
          }}
        >
          <span>✓ پوشش ۲۵ دسته‌بندی تخصصی</span>
          <span>•</span>
          <span>✓ پرداخت محافظت‌شده</span>
          <span>•</span>
          <span>✓ ۳۱ استان کشور</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
