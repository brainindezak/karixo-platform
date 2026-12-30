"use client";

import { useState, useMemo } from "react";
import { ChevronDown, HelpCircle, Search, ShieldCheck, CheckCircle2 } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Input } from "@/components/ui/Input";
import { FAQ_ITEMS } from "./faqData";

const CATEGORY_TABS = [
  { id: "all", label: "همه سوالات" },
  { id: "escrow", label: "پرداخت و تسویه" },
  { id: "client", label: "راهنمای کارفرمایان" },
  { id: "specialist", label: "راهنمای متخصصان" },
  { id: "dispute", label: "داوری و بازگشت وجه" },
];

export default function FAQPage() {
  const [openIndex, setOpenIndex] = useState<string | null>("1");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  const filteredFaqs = useMemo(() => {
    return FAQ_ITEMS.filter((item) => {
      if (activeTab !== "all" && item.category !== activeTab) return false;
      if (search.trim()) {
        const qLower = search.trim().toLowerCase();
        return item.q.toLowerCase().includes(qLower) || item.a.toLowerCase().includes(qLower);
      }
      return true;
    });
  }, [activeTab, search]);

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white font-sans">
      <Navbar />

      <section className="relative border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 to-transparent py-16 text-center overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-3xl mx-auto px-4 sm:px-6 relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-bold text-blue-400 mb-4">
            <HelpCircle size={14} />
            <span>پایگاه دانش و سوالات متداول</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black mb-3 tracking-tight">
            پرسش‌های متداول کاربران
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-xl mx-auto mb-6 leading-relaxed">
            پاسخ‌های شفاف و کامل به پرتکرارترین پرسش‌های کارفرمایان و متخصصان درباره نحوه کارکرد کاریکسو
          </p>

          {/* Quick Search */}
          <div className="relative max-w-md mx-auto">
            <Search size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در سوالات..."
              className="w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl pr-11 pl-4 py-3 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-blue-500 transition-colors backdrop-blur-xl"
            aria-label="جستجو در سوالات" />
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-10 space-y-6">
        {/* Category Tabs */}
        <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === tab.id
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-zinc-900/80 border border-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* FAQ Accordion List */}
        <div className="space-y-3">
          {filteredFaqs.length === 0 ? (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center text-xs text-zinc-400">
              سوالی مطابق با عبارت جستجوی شما یافت نشد.
            </div>
          ) : (
            filteredFaqs.map((item) => {
              const isOpen = openIndex === item.id;
              return (
                <div
                  key={item.id}
                  className={`bg-zinc-900/60 border rounded-2xl overflow-hidden transition-all duration-200 card-lift ${
                    isOpen ? "border-blue-500/40 bg-zinc-900/90 shadow-lg shadow-black/40" : "border-zinc-800/80 hover:border-zinc-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenIndex(isOpen ? null : item.id)}
                    aria-expanded={isOpen}
                    aria-controls={`faq-answer-${item.id}`}
                    className="w-full flex items-center justify-between p-5 text-right transition-colors cursor-pointer"
                  >
                    <span className="font-bold text-xs sm:text-sm text-white leading-relaxed">{item.q}</span>
                    <ChevronDown
                      size={18}
                      className={`text-zinc-400 transition-transform duration-300 shrink-0 mr-3 ${
                        isOpen ? "rotate-180 text-blue-400" : ""
                      }`}
                    />
                  </button>
                  <div
                    id={`faq-answer-${item.id}`}
                    className={`grid transition-all duration-200 ${isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                  >
                    <div className="overflow-hidden">
                      <div className="px-5 pb-5 text-xs sm:text-[13px] text-zinc-300 leading-7 border-t border-zinc-800/60 mt-1 pt-3">
                        {item.a}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
