"use client";

import { useState } from "react";
import { Mail, MapPin, MessageSquare, Send, Sparkles } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

export default function ContactPage() {
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!form.name || !form.message) {
      showToast("error", "نام و پیام الزامی هستند");
      return;
    }
    setSending(true);
    playClickTick();
    try {
      // Create a support ticket via the real API
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: `پیام از صفحه تماس: ${form.name}`,
          description: `ایمیل/تماس: ${form.email || "ندارد"}\n\n${form.message}`,
          category: "other",
          priority: "normal",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", "پیام شما با موفقیت ثبت شد. همکاران ما به‌زودی با شما تماس می‌گیرند.");
        setForm({ name: "", email: "", message: "" });
      } else {
        showToast("error", data.message || "خطا در ارسال پیام");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white font-sans">
      <ToastContainer />
      <Navbar />

      <section className="relative border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 to-transparent py-16 text-center overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-4xl mx-auto px-4 sm:px-6 relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-bold text-blue-400 mb-4">
            <Sparkles size={14} />
            <span>مرکز ارتباط و صدای مشتریان کاریکسو</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black mb-3 tracking-tight">ارتباط و پشتیبانی</h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-xl mx-auto">تیم پشتیبانی، داوری و روابط عمومی کاریکسو همواره پاسخگوی شماست</p>
        </div>
      </section>

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Contact Info */}
        <div className="space-y-4">
          <h2 className="text-base font-bold text-white mb-4">راه‌های ارتباط مستقیم</h2>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 flex items-center gap-4 card-lift">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <Mail size={22} />
            </div>
            <div>
              <div className="text-xs text-zinc-400 mb-0.5 font-medium">پست الکترونیک رسمی</div>
              <a href="mailto:support@karixo.ir" className="font-bold text-base hover:text-emerald-400 transition-colors" dir="ltr">support@karixo.ir</a>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 flex items-center gap-4 card-lift">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
              <MapPin size={22} />
            </div>
            <div>
              <div className="text-xs text-zinc-400 mb-0.5 font-medium">دفتر مرکزی</div>
              <p className="font-bold text-sm text-zinc-200">ایران — پشتیبانی آنلاین در سراسر کشور</p>
            </div>
          </div>

          <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-3xl p-5 text-xs text-zinc-400 leading-relaxed">
            <span className="text-white font-bold block mb-1">ساعات کاری و پاسخگویی:</span>
            شنبه تا پنجشنبه: ۹:۰۰ الی ۱۸:۰۰ — پشتیبانی آنلاین ۲۴ ساعته
          </div>
        </div>

        {/* Form */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 space-y-4 shadow-xl">
          <div className="flex items-center gap-2 mb-2">
            <MessageSquare size={18} className="text-blue-400" />
            <h2 className="text-base font-bold text-white">ارسال پیام مستقیم به پشتیبانی</h2>
          </div>
          <Input
            label="نام و نام خانوادگی"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="نام شما"
            required
            className="bg-zinc-950/60"
          />
          <Input
            label="آدرس ایمیل یا شماره تماس"
            type="email"
            dir="ltr"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="example@email.com"
            className="bg-zinc-950/60"
          />
          <Textarea
            label="متن پیام شما"
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            rows={5}
            placeholder="پرسش، پیشنهاد یا گزارش خود را بنویسید..."
            required
            className="bg-zinc-950/60"
          />
          <Button className="w-full cta-shine bg-blue-600 hover:bg-blue-500 font-bold rounded-2xl py-3.5 shadow-lg shadow-blue-600/25 text-xs" size="lg" onClick={send} loading={sending}>
            <Send size={15} className="ml-2" />
            ارسال پیام به تیم کاریکسو
          </Button>
        </div>
      </main>

      <Footer />
    </div>
  );
}
