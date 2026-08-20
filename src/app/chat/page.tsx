"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Send,
  Paperclip,
  Search,
  MessageSquare,
  Phone,
  MoreVertical,
  Check,
  CheckCheck,
  Trash2,
  Flag,
  Ban,
  Unlock,
  FileText,
  Copy,
  ShieldCheck,
  CreditCard,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { formatJalaliDate, formatJalaliTime } from "@/core/utils/jalali";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

interface Conversation {
  id: string;
  participantIds: string[];
  participantName: string;
  participantRole: string;
  participantAvatar: string | null;
  counterpartUserId: string | null;
  counterpartProfileId: string | null;
  contactUnlocked: boolean;
  counterpartPhone: string | null;
  isBlocked: boolean;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  relatedRequestId?: string | null;
  relatedRequestTitle?: string | null;
  relatedRequestStatus?: string | null;
}

interface Message {
  id: string;
  senderId: string;
  content: string;
  attachmentUrl?: string | null;
  attachmentType?: string | null;
  createdAt: string;
  isRead: boolean;
}

export default function ChatWorkspace() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [newMessage, setNewMessage] = useState("");
  const [search, setSearch] = useState("");
  const [inChatSearch, setInChatSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reporting, setReporting] = useState(false);
  const [clearTarget, setClearTarget] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const session = useCurrentUser();
  const currentUser = { id: session.user?.id, firstName: session.user?.firstName };

  const loadConversations = () => {
    fetch("/api/chat/conversations", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setConversations(d.data);
          if (d.data.length > 0 && !activeId) setActiveId(d.data[0].id);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/chat/messages?conversationId=${activeId}`, { headers: authHeaders() });
        const data = await res.json();
        if (active && data.success) setMessages(data.data);
      } catch {
        /* silent */
      }
    })();
    return () => {
      active = false;
    };
  }, [activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendContent = async (
    content: string,
    attachment?: { url: string; type: string }
  ) => {
    if (!content.trim() || !activeId) return;
    setSending(true);
    playClickTick();
    const optimistic: Message = {
      id: `tmp_${Date.now()}`,
      senderId: currentUser.id || "usr_client_1",
      content,
      attachmentUrl: attachment?.url,
      attachmentType: attachment?.type,
      createdAt: new Date().toISOString(),
      isRead: false,
    };
    setMessages((prev) => [...prev, optimistic]);
    const cleanContent = content;
    setNewMessage("");
    try {
      const res = await fetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          conversationId: activeId,
          content: cleanContent,
          ...(attachment ? { attachmentUrl: attachment.url, attachmentType: attachment.type } : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        showToast("error", data?.message || "خطا در ارسال پیام");
        if (res.status === 403 && data?.error === "CONVERSATION_BLOCKED") {
          loadConversations();
        }
      } else {
        loadConversations();
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => {
    void sendContent(newMessage);
  };

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      let url: string | null = null;
      let contentType = file.type;
      if (file.type.startsWith("image/")) {
        const processed = await processImage(file, { maxDimension: 1280, quality: 0.82 });
        url = await uploadImage(processed.blob, "chat", authHeaders);
        contentType = processed.blob.type;
      } else {
        const form = new FormData();
        form.append("file", file);
        form.append("folder", "chat");
        const res = await fetch("/api/files/upload", { method: "POST", headers: authHeaders(), body: form });
        const data = await res.json();
        if (res.ok && data.success) {
          url = data.data.url;
          contentType = data.data.contentType;
        }
      }
      if (url) {
        const isImage = contentType.startsWith("image/");
        await sendContent(isImage ? "تصویر" : `فایل: ${file.name}`, {
          url,
          type: contentType,
        });
      } else {
        showToast("error", "خطا در بارگذاری فایل");
      }
    } catch {
      showToast("error", "فایل نامعتبر است");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleReport = async () => {
    if (!activeId || reportReason.trim().length < 5) {
      showToast("error", "لطفا شرح مشکل را بنویسید");
      return;
    }
    setReporting(true);
    try {
      const conv = conversations.find((c) => c.id === activeId);
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          subject: `گزارش مشکل در گفتگو با ${conv?.participantName ?? ""}`,
          description: reportReason.trim(),
          category: "other",
          relatedRequestId: conv?.relatedRequestId || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "گزارش شما ثبت شد. تیم پشتیبانی بررسی می‌کند.");
        setReportOpen(false);
        setReportReason("");
      } else {
        showToast("error", data.message || "خطا در ثبت گزارش");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setReporting(false);
    }
  };

  const handleClear = async () => {
    if (!activeId) return;
    setClearing(true);
    try {
      const res = await fetch(`/api/chat/conversations/${activeId}/clear`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "گفتگو پاک شد");
        setMessages([]);
        setClearTarget(false);
        loadConversations();
      } else {
        showToast("error", data.message || "خطا در پاک کردن گفتگو");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setClearing(false);
    }
  };

  const handleBlock = async () => {
    if (!activeId) return;
    setBlocking(true);
    try {
      const conv = conversations.find((c) => c.id === activeId);
      const res = await fetch(conv?.isBlocked ? "/api/chat/unblock" : "/api/chat/block", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ conversationId: activeId }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "انجام شد");
        setMenuOpen(false);
        loadConversations();
      } else {
        showToast("error", data.message || "خطا");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setBlocking(false);
    }
  };

  const copyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      showToast("success", "شماره تلفن کپی شد");
    } catch {
      showToast("info", phone);
    }
  };

  const activeConv = conversations.find((c) => c.id === activeId);
  const filteredConvs = conversations.filter((c) =>
    c.participantName.includes(search) || c.relatedRequestTitle?.includes(search)
  );

  const filteredMessages = inChatSearch.trim()
    ? messages.filter((m) => m.content.includes(inChatSearch.trim()))
    : messages;

  const formatTime = (iso: string) => {
    const date = new Date(iso);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff < 60000) return "همین الان";
    if (diff < 3600000) return `${Math.floor(diff / 60000)} دقیقه پیش`;
    if (diff < 86400000) return formatJalaliTime(date);
    return formatJalaliDate(date);
  };

  return (
    <div className="h-screen flex flex-col bg-[#050507] text-white overflow-hidden">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 shrink-0">
        <div className="px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={session.user?.role === "specialist" ? "/specialist/dashboard" : "/client/dashboard"}
              className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              <ArrowRight size={16} />
              <span>بازگشت به میز کار</span>
            </Link>
            <span className="text-zinc-700">|</span>
            <div className="flex items-center gap-2 font-bold text-sm text-white">
              <MessageSquare size={16} className="text-blue-400" />
              <span>پیام‌رسان امن و اختصاصی کاریکسو</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-emerald-400 flex items-center gap-1">
              <ShieldCheck size={14} />
              <span className="hidden sm:inline">تحت نظارت گاردین هوش مصنوعی</span>
            </span>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Conversation list */}
        <aside className={`${activeId ? "hidden md:flex" : "flex"} flex-col w-full md:w-80 border-l border-zinc-800/80 bg-[#07070a] shrink-0`}>
          <div className="p-4 border-b border-zinc-800/80">
            <div className="relative">
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی مکالمات..."
                className="w-full bg-zinc-900/80 border border-zinc-800 rounded-xl pr-9 pl-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-blue-500"
              aria-label="جستجوی مکالمات" />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-zinc-500">در حال بارگذاری گفتگوها...</div>
            ) : filteredConvs.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">مکالمه‌ای یافت نشد</div>
            ) : (
              filteredConvs.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => {
                    playClickTick();
                    setActiveId(conv.id);
                  }}
                  className={`w-full flex items-start gap-3 p-4 text-right border-b border-zinc-800/60 transition-all cursor-pointer
                    ${activeId === conv.id ? "bg-zinc-900 border-r-2 border-r-blue-500" : "hover:bg-zinc-900/50"}`}
                >
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-sm">
                      {conv.participantName[0]}
                    </div>
                    {conv.unreadCount > 0 && (
                      <span className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center animate-pulse">
                        {conv.unreadCount.toLocaleString("fa-IR")}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-xs text-white truncate">{conv.participantName}</span>
                      <span className="text-[10px] text-zinc-500 shrink-0 mr-1">
                        {formatTime(conv.lastMessageAt || new Date().toISOString())}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 truncate">{conv.lastMessagePreview || "—"}</p>
                    <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                      {conv.relatedRequestTitle && (
                        <span className="text-[10px] text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-md truncate max-w-[140px]">
                          {conv.relatedRequestTitle}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Chat area */}
        <main className={`${activeId ? "flex" : "hidden md:flex"} flex-col flex-1 min-w-0 bg-[#050507]`}>
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-zinc-500 text-xs">
              یک گفتگو را از لیست سمت راست انتخاب کنید
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800/80 bg-[#07070a]">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setActiveId(null)}
                    className="md:hidden p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400"
                    aria-label="بازگشت"
                  >
                    <ArrowRight size={18} />
                  </button>
                  <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-sm">
                    {activeConv.participantName[0]}
                  </div>
                  <div>
                    <div className="font-bold text-sm text-white">{activeConv.participantName}</div>
                    <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                      <span>{activeConv.participantRole === "specialist" ? "متخصص تایید شده" : "کارفرما"}</span>
                      <span className="text-emerald-400 font-bold">• پرداخت محافظت‌شده</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeConv.relatedRequestId && (
                    <Link
                      href={`/requests/${activeConv.relatedRequestId}`}
                      className="hidden sm:inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 bg-blue-500/10 px-3 py-1.5 rounded-xl border border-blue-500/20"
                    >
                      <CreditCard size={13} />
                      <span>مشاهده جزئیات سفارش</span>
                    </Link>
                  )}

                  <button
                    className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                    aria-label="تماس"
                    onClick={() => setCallOpen(true)}
                  >
                    <Phone size={17} aria-hidden="true" />
                  </button>
                  <div className="relative">
                    <button
                      className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      aria-label="گزینه‌ها"
                      onClick={() => setMenuOpen((v) => !v)}
                    >
                      <MoreVertical size={17} aria-hidden="true" />
                    </button>
                    {menuOpen && (
                      <>
                        <button
                          type="button"
                          aria-label="بستن منو"
                          tabIndex={-1}
                          className="fixed inset-0 z-10 cursor-default"
                          onClick={() => setMenuOpen(false)}
                        />
                        <div className="absolute left-0 top-full mt-1 w-56 bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl z-20 overflow-hidden backdrop-blur-xl">
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setClearTarget(true);
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-xs text-zinc-300 hover:bg-zinc-900 transition-colors"
                          >
                            <Trash2 size={14} />
                            پاک کردن گفتگو
                          </button>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setReportOpen(true);
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-xs text-zinc-300 hover:bg-zinc-900 transition-colors"
                          >
                            <Flag size={14} />
                            گزارش تخلف به پشتیبانی
                          </button>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              void handleBlock();
                            }}
                            disabled={blocking}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-xs text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                          >
                            {activeConv.isBlocked ? <Unlock size={14} /> : <Ban size={14} />}
                            {activeConv.isBlocked ? "رفع مسدودیت" : "مسدودسازی این کاربر"}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Messages area */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
                {filteredMessages.map((msg) => {
                  const isMine = msg.senderId === (currentUser.id || "usr_client_1");
                  const isImage = msg.attachmentType?.startsWith("image/");
                  return (
                    <div key={msg.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm ${
                          isMine
                            ? "bg-blue-600 text-white rounded-tl-sm shadow-md shadow-blue-600/20"
                            : "bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-tr-sm"
                        }`}
                      >
                        {msg.attachmentUrl && isImage && (
                          <button
                            type="button"
                            aria-label="باز کردن پیوست در پنجره جدید"
                            className="block mb-2"
                            onClick={() => window.open(msg.attachmentUrl || "", "_blank")}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={msg.attachmentUrl}
                              alt={msg.content}
                              className="rounded-xl max-h-64 w-auto cursor-pointer"
                            />
                          </button>
                        )}
                        {msg.attachmentUrl && !isImage && (
                          <a
                            href={msg.attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-2 mb-1.5 text-xs underline text-cyan-300 font-medium"
                          >
                            <FileText size={14} />
                            {msg.content}
                          </a>
                        )}
                        {!msg.attachmentUrl && (
                          <p className="leading-relaxed break-words">{msg.content}</p>
                        )}
                        <div className="flex items-center gap-1 justify-start mt-1 opacity-60 text-[10px]">
                          <span>{formatJalaliTime(msg.createdAt)}</span>
                          {isMine && (msg.isRead ? <CheckCheck size={12} /> : <Check size={12} />)}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Input bar */}
              <div className="border-t border-zinc-800/80 p-4 bg-[#07070a]">
                <div className="flex items-center gap-2">
                  <button
                    className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-white shrink-0 disabled:opacity-50 transition-colors cursor-pointer"
                    aria-label="پیوست فایل"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip size={16} />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    aria-label="پیوست فایل به گفتگو"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={handleAttachment}
                  />
                  <input
                    type="text"
                    aria-label="نوشتن پیام"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={activeConv.isBlocked ? "این گفتگو مسدود شده است" : "پیام خود را بنویسید..."}
                    disabled={activeConv.isBlocked}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-blue-500 transition-colors"
                  />
                  <Button
                    onClick={handleSend}
                    loading={sending}
                    disabled={!newMessage.trim() || activeConv.isBlocked}
                    size="sm"
                    className="cta-shine bg-blue-600 hover:bg-blue-500 text-white rounded-xl px-4 font-bold"
                  >
                    <Send size={15} />
                  </Button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {/* Call modal */}
      <Modal open={callOpen} onClose={() => setCallOpen(false)} title="تماس تلفنی" size="sm">
        <div className="text-center space-y-4 py-3">
          {activeConv?.contactUnlocked && activeConv.counterpartPhone ? (
            <>
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                <Phone size={24} />
              </div>
              <div>
                <div className="font-bold text-white text-base">{activeConv.participantName}</div>
                <div className="text-sm font-bold text-cyan-400 mt-1" dir="ltr">
                  {activeConv.counterpartPhone}
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <a href={`tel:${activeConv.counterpartPhone}`} className="flex-1">
                  <Button className="w-full bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">
                    <Phone size={14} className="ml-1" />
                    تماس مستقیم
                  </Button>
                </a>
                <Button variant="outline" className="border-zinc-700 text-xs rounded-xl" onClick={() => void copyPhone(activeConv.counterpartPhone || "")}>
                  <Copy size={14} className="ml-1" />
                  کپی
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Ban size={24} />
              </div>
              <div>
                <div className="font-bold text-white text-base">اطلاعات تماس هنوز آزاد نشده است</div>
                <p className="text-xs text-zinc-400 leading-relaxed mt-2">
                  اطلاعات تماس مستقیم فقط وقتی آزاد می‌شود که قرارداد، سیاست پرداخت و سیاست خدمت اجازه بدهند. پرداخت به‌تنهایی بلیت خرید تماس نیست.
                </p>
              </div>
              <Button variant="outline" className="w-full border-zinc-800 text-xs rounded-xl" onClick={() => setCallOpen(false)}>
                متوجه شدم
              </Button>
            </>
          )}
        </div>
      </Modal>

      {/* Report modal */}
      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="گزارش تخلف به داوری کاریکسو" size="md">
        <div className="space-y-4">
          <p className="text-xs text-zinc-400 leading-relaxed">
            لطفاً علت گزارش خود در مورد گفتگوی با {activeConv?.participantName} را شرح دهید.
          </p>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            rows={4}
            placeholder="شرح تخلف یا مشکل..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-xs text-white outline-none focus:border-blue-500 resize-none"
          aria-label="شرح تخلف یا مشکل" />
          <div className="flex gap-2">
            <Button className="flex-1 bg-red-600 hover:bg-red-500 text-xs font-bold rounded-xl" loading={reporting} onClick={handleReport}>
              <Flag size={14} className="ml-1" />
              ارسال گزارش به تیم پشتیبانی
            </Button>
            <Button variant="outline" className="border-zinc-800 text-xs rounded-xl" onClick={() => setReportOpen(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={clearTarget}
        onClose={() => setClearTarget(false)}
        onConfirm={handleClear}
        loading={clearing}
        title="پاک کردن تاریخچه گفتگو"
        description="پیام‌های این گفتگو پاک خواهند شد. آیا اطمینان دارید؟"
        confirmText="بله، پاک شود"
        variant="danger"
      />
    </div>
  );
}
