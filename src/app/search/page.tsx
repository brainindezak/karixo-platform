"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Search as SearchIcon, Sparkles } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { HighlightMatch } from "@/components/ui/HighlightMatch";
import { playClickTick } from "@/core/sound/soundEngine";

interface SearchResult {
  id: string;
  type: "category" | "service" | "specialist" | "province";
  title: string;
  subtitle?: string;
  icon?: string;
  href: string;
}

const typeLabels: Record<SearchResult["type"], string> = {
  category: "دسته‌بندی",
  service: "خدمت",
  specialist: "متخصص",
  province: "استان",
};

function SearchContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQuery = searchParams.get("q") || "";

  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(initialQuery.trim().length >= 2);
  const [message, setMessage] = useState(
    initialQuery.trim().length < 2 ? "برای جستجو حداقل ۲ کاراکتر وارد کنید" : ""
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const searchApi = useCallback(async (value: string) => {
    const res = await fetch(`/api/search?q=${encodeURIComponent(value)}`);
    return res.json();
  }, []);

  const runSearch = useCallback(
    async (value: string) => {
      if (value.trim().length < 2) {
        setResults([]);
        setTotal(0);
        setMessage("برای جستجو حداقل ۲ کاراکتر وارد کنید");
        return;
      }
      setLoading(true);
      try {
        const data = await searchApi(value);
        if (data.success) {
          setResults(data.data.results);
          setTotal(data.data.total);
          setMessage(data.message || "");
        }
      } catch {
        setMessage("خطا در ارتباط با سرور");
      } finally {
        setLoading(false);
      }
    },
    [searchApi]
  );

  useEffect(() => {
    if (!initialQuery || initialQuery.trim().length < 2) return;
    let active = true;
    searchApi(initialQuery)
      .then((data) => {
        if (!active) return;
        if (data.success) {
          setResults(data.data.results);
          setTotal(data.data.total);
          setMessage(data.message || "");
        }
      })
      .catch(() => {
        if (active) setMessage("خطا در ارتباط با سرور");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialQuery, searchApi]);

  const handleChange = (value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      runSearch(value);
      const params = new URLSearchParams();
      if (value) params.set("q", value);
      router.replace(`/search?${params.toString()}`);
    }, 300);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white font-sans">
      <Navbar />

      <section className="relative border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 to-transparent py-14 overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-3xl mx-auto px-4 sm:px-6 relative z-10 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-bold text-blue-400 mb-4">
            <Sparkles size={14} />
            <span>جستجوی هوشمند و سراسری کاریکسو</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black mb-6 tracking-tight">جستجو در بازار کاریکسو</h1>
          <div className="relative">
            <SearchIcon size={20} className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              // The sole purpose of /search is the query box, so focusing it
              // on load matches user expectation rather than stealing focus.
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={query}
              onChange={(e) => handleChange(e.target.value)}
              placeholder="جستجوی خدمت، نام متخصص، دسته‌بندی یا شهر..."
              aria-label="جستجو"
              className="w-full bg-zinc-900/80 border border-zinc-800 rounded-2xl pr-12 pl-4 py-4 text-sm text-white placeholder:text-zinc-400 outline-none
                focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all backdrop-blur-xl"
            />
          </div>
        </div>
      </section>

      <section className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-10">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl bg-zinc-900/60" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <EmptyState
            icon={<SearchIcon size={40} className="text-zinc-600" />}
            title={query.length < 2 ? "جستجوی خود را آغاز کنید" : "نتیجه‌ای یافت نشد"}
            description={message || "عبارت دیگری را امتحان کنید یا درخواست خود را ثبت کنید"}
          />
        ) : (
          <>
            <p className="text-xs text-zinc-400 mb-4">
              {total.toLocaleString("fa-IR")} نتیجه در کاریکسو یافت شد
            </p>
            <div className="space-y-2.5">
              {results.map((result) => (
                <Link
                  key={result.id}
                  href={result.href as never}
                  onClick={playClickTick}
                  className="flex items-center gap-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4
                    hover:border-blue-500/40 hover:bg-zinc-900 transition-all group card-lift"
                >
                  <span className="text-2xl shrink-0">{result.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-white group-hover:text-blue-400 transition-colors">
                        <HighlightMatch text={result.title} query={query} />
                      </span>
                      <Badge variant="default" size="sm">{typeLabels[result.type]}</Badge>
                    </div>
                    {result.subtitle && (
                      <p className="text-xs text-zinc-400 mt-1">{result.subtitle}</p>
                    )}
                  </div>
                  <ChevronLeft size={18} className="text-zinc-500 shrink-0" />
                </Link>
              ))}
            </div>
          </>
        )}
      </section>

      <Footer />
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <SearchContent />
    </Suspense>
  );
}
