// Server-rendered specialist card for SEO landing pages. Pure server component
// (no hooks, no client JS) so the crawler sees full content in initial HTML.
// Exposes ONLY public data — never phone/email/financial/account info.
import Link from "next/link";
import { Star, BadgeCheck, Briefcase, MapPin } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import type { SeoSpecialistCard } from "@/services/seo/serviceSeo";

function faNum(n: number) {
  return n.toLocaleString("fa-IR");
}

export function ServiceSpecialistCard({ s }: { s: SeoSpecialistCard }) {
  const location = [s.cityName, s.provinceName].filter(Boolean).join("، ");
  return (
    <Link
      href={`/specialists/${s.id}`}
      className="group flex flex-col gap-3 rounded-3xl border border-zinc-800/80 bg-zinc-900/50 p-5 transition-all hover:border-blue-500/40 hover:bg-zinc-900"
    >
      <div className="flex items-center gap-3">
        <Avatar src={s.avatarUrl} alt={s.fullName} fallback={s.fullName} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate font-bold text-white">{s.fullName}</h3>
            {s.isVerified && (
              <BadgeCheck size={16} className="shrink-0 text-blue-400" aria-label="احراز هویت شده" />
            )}
          </div>
          {location && (
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-400">
              <MapPin size={11} /> {location}
            </p>
          )}
        </div>
      </div>

      {s.bio && <p className="line-clamp-2 text-xs leading-relaxed text-zinc-400">{s.bio}</p>}

      {s.skills.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {s.skills.slice(0, 3).map((skill) => (
            <span
              key={skill}
              className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-0.5 text-[10px] text-zinc-300"
            >
              {skill}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center gap-4 border-t border-zinc-800/60 pt-3 text-[11px] text-zinc-400">
        {s.totalReviews > 0 ? (
          <span className="flex items-center gap-1 text-amber-400">
            <Star size={12} className="fill-amber-400" /> {s.rating.toLocaleString("fa-IR")}
            <span className="text-zinc-500">({faNum(s.totalReviews)} نظر)</span>
          </span>
        ) : (
          <span className="text-zinc-500">متخصص تأیید‌شده</span>
        )}
        {s.completedJobs > 0 && (
          <span className="flex items-center gap-1">
            <Briefcase size={12} /> {faNum(s.completedJobs)} کار موفق
          </span>
        )}
        {s.experienceYears > 0 && <span>{faNum(s.experienceYears)} سال تجربه</span>}
      </div>
    </Link>
  );
}
