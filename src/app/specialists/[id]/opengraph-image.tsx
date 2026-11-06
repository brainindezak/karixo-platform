import { ImageResponse } from "next/og";
import { OG_FONT_FAMILY, loadOgFonts } from "@/core/og/fonts";
import { OG_SIZE } from "@/core/og/brandShareImage";
import { getSpecialistByIdDb } from "@/services/search/specialistSearch";

export const runtime = "nodejs";
export const alt = "پروفایل متخصص کاریکسو";
export const size = OG_SIZE;
export const contentType = "image/png";

function SpecialistOgMarkup({
  name,
  skills,
  cityName,
  provinceName,
  rating,
  reviewCount,
}: {
  name: string;
  skills: string[];
  cityName?: string | null;
  provinceName?: string | null;
  rating: number;
  reviewCount: number;
}) {
  const locationPart =
    cityName && provinceName
      ? `${cityName}، ${provinceName}`
      : provinceName ?? cityName ?? null;
  const headline = skills.length > 0 ? skills.slice(0, 2).join("، ") : "متخصص";

  return (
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
          "radial-gradient(circle at 30% 30%, rgba(37, 99, 235, 0.35), transparent 70%), radial-gradient(circle at 80% 80%, rgba(14, 165, 233, 0.2), transparent 50%)",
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
        پروفایل تأیید‌شده
      </div>

      <div
        style={{
          fontSize: 72,
          fontWeight: 900,
          letterSpacing: -1,
          marginBottom: 16,
          color: "#ffffff",
        }}
      >
        {name}
      </div>

      <div
        style={{
          fontSize: 32,
          color: "#a1a1aa",
          maxWidth: 900,
          lineHeight: 1.5,
          marginBottom: 28,
        }}
      >
        {`${headline}${locationPart ? ` — ${locationPart}` : ""}`}
      </div>

      {reviewCount > 0 ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            fontSize: 26,
            color: "#fbbf24",
            fontWeight: 700,
            marginBottom: 18,
          }}
        >
          <span>★ {rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}</span>
          <span style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#fbbf24" }} />
          <span>{reviewCount.toLocaleString("fa-IR")} نظر</span>
        </div>
      ) : null}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          fontSize: 22,
          color: "#38bdf8",
          fontWeight: 700,
        }}
      >
        <span>وضعیت مالی قابل پیگیری</span>
        <span style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#38bdf8" }} />
        <span>کاریکسو</span>
      </div>
    </div>
  );
}

export default async function SpecialistOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let name = "متخصص کاریکسو";
  let skills: string[] = [];
  let cityName: string | null = null;
  let provinceName: string | null = null;
  let rating = 0;
  let reviewCount = 0;

  try {
    const specialist = await getSpecialistByIdDb(id);
    if (specialist) {
      name = specialist.fullName || name;
      skills = specialist.skills ?? [];
      cityName = specialist.cityName ?? null;
      provinceName = specialist.provinceName ?? null;
      // Same truth rule as JSON-LD: rating only when real reviews exist.
      if (specialist.totalReviews > 0 && Number(specialist.rating) > 0) {
        rating = Number(specialist.rating);
        reviewCount = specialist.totalReviews;
      }
    }
  } catch {
    // ignore — render a generic card
  }

  const fonts = await loadOgFonts();
  return new ImageResponse(
    <SpecialistOgMarkup
      name={name}
      skills={skills}
      cityName={cityName}
      provinceName={provinceName}
      rating={rating}
      reviewCount={reviewCount}
    />,
    { ...OG_SIZE, fonts }
  );
}
