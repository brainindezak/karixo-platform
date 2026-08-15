"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot,
  X,
  Send,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ChatMessage {
  id: string;
  sender: "user" | "agent";
  text: string;
  suggestedActions?: Array<{ label: string; href: string; variant?: string }>;
}

let msgSeq = 0;
function getNextMsgId(prefix: string): string {
  msgSeq++;
  return `${prefix}_${msgSeq}`;
}

const QUICK_PROMPTS = [
  "نحوه کارکرد صندوق امانت چطوریه؟",
  "چطور سفارش کار ثبت کنم؟",
  "راهنمای ثبت‌نام و شروع کار متخصصین",
  "در صورت نارضایتی از کار چه می‌شود؟",
];

export function KarixoAssistantWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "agent",
      text: "سلام! من دستیار هوشمند ۲۴ ساعته کاریکسو هستم. در پیدا کردن متخصص، نحوه کارکرد صندوق امانت (Escrow) و ثبت رایگان سفارش همراه شما هستم. چطور می‌توانم کمکتان کنم؟",
      suggestedActions: [
        { label: "ثبت رایگان سفارش", href: "/client/create-request", variant: "primary" },
        { label: "کاوش بازار خدمات", href: "/explore", variant: "default" },
      ],
    },
  ]);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: getNextMsgId("u"),
      sender: "user",
      text,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/agent/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const agentMsg: ChatMessage = {
          id: getNextMsgId("a"),
          sender: "agent",
          text: data.data.reply,
          suggestedActions: data.data.suggestedActions,
        };
        setMessages((prev) => [...prev, agentMsg]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: getNextMsgId("err"),
            sender: "agent",
            text: "متاسفانه مشکلی در ارتباط رخ داد. می‌توانید با پشتیبانی ما تماس بگیرید یا سوالتان را دوباره مطرح کنید.",
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: getNextMsgId("err"),
          sender: "agent",
          text: "خطا در برقراری ارتباط با دستیار هوشمند.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-6 left-6 z-50 pointer-events-auto">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="mb-3 w-[92vw] sm:w-96 h-[540px] max-h-[80vh] bg-zinc-950/90 border border-blue-500/30 rounded-3xl shadow-2xl shadow-black/90 flex flex-col overflow-hidden backdrop-blur-2xl"
          >
            {/* Widget Header */}
            <div className="px-5 py-4 border-b border-zinc-800/80 bg-gradient-to-r from-blue-950/40 to-zinc-950 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center">
                  <Bot size={18} />
                </div>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-white flex items-center gap-1.5">
                    <span>دستیار هوشمند کاریکسو</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  </h4>
                  <p className="text-[10px] text-zinc-400 font-mono">24/7 AI AUTONOMOUS AGENT</p>
                </div>
              </div>

              <button
                onClick={() => setIsOpen(false)}
                className="w-7 h-7 rounded-xl hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="بستن چت"
              >
                <X size={16} />
              </button>
            </div>

            {/* Message Stream */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed ${
                      msg.sender === "user"
                        ? "bg-blue-600 text-white rounded-tl-sm shadow-md shadow-blue-600/20"
                        : "bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-tr-sm"
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>

                    {/* Action buttons suggested by AI */}
                    {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-zinc-800/80 flex flex-wrap gap-1.5">
                        {msg.suggestedActions.map((act) => (
                          <Link
                            key={act.href}
                            href={act.href}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 hover:bg-blue-500/25 text-[11px] font-bold transition-all"
                          >
                            <span>{act.label}</span>
                            <ArrowLeft size={11} />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex justify-start">
                  <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-2.5 rounded-tr-sm flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Prompts Carousel */}
            {messages.length <= 2 && (
              <div className="px-3 py-2 border-t border-zinc-800/60 bg-zinc-950/40 flex gap-1.5 overflow-x-auto no-scrollbar">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    onClick={() => handleSend(q)}
                    className="shrink-0 text-[10px] text-zinc-400 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2.5 py-1 rounded-lg transition-all cursor-pointer truncate max-w-[200px]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {/* Input Bar */}
            <div className="p-3 border-t border-zinc-800/80 bg-zinc-950">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="سوال یا درخواست خود را بنویسید..."
                  className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-blue-500 transition-colors"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={!input.trim() || loading}
                  className="cta-shine bg-blue-600 hover:bg-blue-500 text-white rounded-xl px-3 font-bold"
                >
                  <Send size={14} />
                </Button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Agent Orb Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative group flex items-center gap-2.5 bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white px-4 py-3 rounded-full shadow-2xl shadow-blue-600/40 transition-all duration-300 cursor-pointer card-lift"
        aria-label="گفتگو با دستیار هوشمند کاریکسو"
      >
        <div className="relative">
          <Bot size={20} />
          <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-300 animate-ping" />
        </div>
        <span className="text-xs font-bold font-mono tracking-wide hidden sm:inline">
          دستیار هوشمند ۲۴ ساعته
        </span>
      </button>
    </div>
  );
}
export default KarixoAssistantWidget;
