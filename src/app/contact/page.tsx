"use client";

import { useState } from "react";
import { Phone, Mail, MapPin, MessageSquare, Send } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { showToast, ToastContainer } from "@/components/ui/Toast";

export default function ContactPage() {
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [sending, setSending] = useState(false);

  const send = () => {
    if (!form.name || !form.message) {
      showToast("error", "نام و پیام الزامی هستند");
      return;
    }
    setSending(true);
    setTimeout(() => {
      showToast("success", "پیام شما دریافت شد. به‌زودی با شما تماس می‌گیریم.");
      setForm({ name: "", email: "", message: "" });
      setSending(false);
    }, 800);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <ToastContainer />
      <Navbar />

      <section className="border-b border-surface bg-gradient-to-b from-accent/5 to-transparent">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h1 className="text-3xl sm:text-4xl font-black mb-3">تماس با ما</h1>
          <p className="text-text-secondary">تیم پشتیبانی کاریکسو در خدمت شماست</p>
        </div>
      </section>

      <section className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Contact Info */}
        <div className="space-y-4">
          <h2 className="text-xl font-bold mb-4">راه‌های ارتباطی</h2>

          <div className="bg-surface border border-border rounded-3xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-accent">
              <Phone size={22} />
            </div>
            <div>
              <div className="text-xs text-text-muted mb-1">تلفن پشتیبانی</div>
              <a href="tel:02112345678" className="font-bold hover:text-accent" dir="ltr">021-12345678</a>
            </div>
          </div>

          <div className="bg-surface border border-border rounded-3xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-success/10 flex items-center justify-center text-success">
              <Mail size={22} />
            </div>
            <div>
              <div className="text-xs text-text-muted mb-1">ایمیل</div>
              <a href="mailto:support@karixo.ir" className="font-bold hover:text-success" dir="ltr">support@karixo.ir</a>
            </div>
          </div>

          <div className="bg-surface border border-border rounded-3xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-warning/10 flex items-center justify-center text-warning">
              <MapPin size={22} />
            </div>
            <div>
              <div className="text-xs text-text-muted mb-1">آدرس دفتر مرکزی</div>
              <p className="font-bold text-sm">تهران، خیابان ولیعصر، پلاک ۱۲۳</p>
            </div>
          </div>

          <div className="bg-accent/10 border border-accent/20 rounded-3xl p-5">
            <p className="text-sm text-text-secondary">
              <strong className="text-text">ساعات پاسخگویی:</strong>
              <br />
              شنبه تا پنجشنبه: ۹ صبح الی ۶ عصر
              <br />
              جمعه: تعطیل
            </p>
          </div>
        </div>

        {/* Form */}
        <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-3 mb-2">
            <MessageSquare size={20} className="text-accent" />
            <h2 className="text-xl font-bold">پیام به ما</h2>
          </div>
          <Input
            label="نام"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="نام کامل"
            required
          />
          <Input
            label="ایمیل"
            type="email"
            dir="ltr"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="example@email.com"
          />
          <Textarea
            label="پیام"
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            rows={5}
            placeholder="پیام خود را بنویسید..."
            required
          />
          <Button className="w-full" size="lg" onClick={send} loading={sending}>
            <Send size={16} />
            ارسال پیام
          </Button>
        </div>
      </section>

      <Footer />
    </div>
  );
}
