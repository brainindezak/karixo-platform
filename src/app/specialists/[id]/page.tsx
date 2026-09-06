import { notFound } from "next/navigation";
import Link from "next/link";
import { Search } from "lucide-react";
import { AppPage } from "@/components/layout/AppPage";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { getPublicSpecialistProfile } from "@/services/search/specialistProfileData";
import SpecialistProfileInteractive from "@/components/specialist/SpecialistProfileInteractive";

// Server component: the FULL profile HTML is rendered on the server, so
// search-engine crawlers see the actual content without executing JavaScript.
// Interactive parts (tabs, booking widget, favourite) are delegated to the
// client island below — which only needs the data already on the page.

export const revalidate = 3600;
export const dynamicParams = true;

export default async function SpecialistProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await getPublicSpecialistProfile(id);
  if (!profile) notFound();

  return (
    <AppPage maxWidth="5xl" footer>
      <div className="space-y-6">
        <PageHeader
          backHref="/specialists"
          backLabel="بازگشت به فهرست متخصصین"
          eyebrow="پروفایل تخصصی"
          title={profile.fullName}
        />

        <SpecialistProfileInteractive
          specialist={{
            id: profile.id,
            fullName: profile.fullName,
            avatarUrl: profile.avatarUrl,
            bio: profile.bio,
            rating: profile.rating,
            totalReviews: profile.totalReviews,
            completedJobs: profile.completedJobs,
            skills: profile.skills,
            isVerified: profile.isVerified,
            isAvailable: profile.isAvailable,
            trustScore: profile.trustScore,
            experienceYears: profile.experienceYears,
            responseTimeMinutes: profile.responseTimeMinutes,
            startingPrice: profile.startingPrice,
            hourlyRate: profile.hourlyRate,
            qualifications: profile.qualifications,
            bookableServices: profile.bookableServices,
          }}
          reviews={profile.reviews}
          portfolio={profile.portfolio}
        />
      </div>
    </AppPage>
  );
}
