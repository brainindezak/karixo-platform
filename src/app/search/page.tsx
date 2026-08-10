"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Search as SearchIcon } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { HighlightMatch } from "@/components/ui/HighlightMatch";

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
  // Derived from the URL query at init: a valid initial query starts in the
  // loading state; a too-short one starts with the validation message.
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

  // Initial query from the URL — same fetch path as typing, race-guarded.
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
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <section className="border-b border-surface bg-gradient-to-b from-accent/5 to-transparent">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
          <h1 className="text-3xl font-black mb-6 text-center">جستجو در کاریکسو</h1>
          <div className="relative">
            <SearchIcon size={20} className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => handleChange(e.target.value)}
              placeholder="خدمات، متخصص، دسته‌بندی یا شهر..."
              aria-label="جستجو"
              className="w-full bg-surface border border-border rounded-2xl pr-12 pl-4 py-4 text-sm outline-none
                focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all"
            />
          </div>
        </div>
      </section>

      <section className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-10">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <EmptyState icon={<SearchIcon size={40} />}
            title={query.length < 2 ? "جستجوی خود را آغاز کنید" : "نتیجه‌ای یافت نشد"}
            description={message || "عبارت دیگری را امتحان کنید یا درخواست خود را ثبت کنید"}
          />
        ) : (
          <>
            <p className="text-sm text-text-secondary mb-4">
              {total.toLocaleString("fa-IR")} نتیجه یافت شد
            </p>
            <div className="space-y-2">
              {results.map((result) => (
                <Link
                  key={result.id}
                  href={result.href as never}
                  className="flex items-center gap-4 bg-surface border border-border rounded-2xl p-4
                    hover:border-accent/40 transition-all group"
                >
                  <span className="text-2xl shrink-0">{result.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm group-hover:text-accent transition-colors">
                        <HighlightMatch text={result.title} query={query} />
                      </span>
                      <Badge variant="default" size="sm">{typeLabels[result.type]}</Badge>
                    </div>
                    {result.subtitle && (
                      <p className="text-xs text-text-muted mt-1">{result.subtitle}</p>
                    )}
                  </div>
                  <ChevronLeft size={18} className="text-text-faint shrink-0" />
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
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <SearchContent />
    </Suspense>
  );
}
