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
import { KarixoBrandLink } from "@/components/ui/KarixoLogo";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { wsService } from "@/core/services/wsService";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/core/hooks/queries/keys";
import {
  useConversationsQuery,
  useMessagesQuery,
  useSendMessageMutation,
  type Conversation,
  type ChatMessage,
} from "@/core/hooks/queries/chat";
import { formatJalaliDate, formatJalaliTime } from "@/core/utils/jalali";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

// Stable empty references so `data ?? []` never allocates a new array per
// render (keeps the scroll effect deps referentially stable).
const EMPTY_CONVERSATIONS: Conversation[] = [];
const EMPTY_MESSAGES: ChatMessage[] = [];

export default function ChatWorkspace() {
  const [activeId, setActiveId] = useState<string | null>(null);
  // true while the user is browsing the conversation list (mobile back button);
  // suppresses the auto-select-first behavior so back keeps showing the list.
  const [listPaused, setListPaused] = useState(false);
  const [newMessage, setNewMessage] = useState("");
  const [search, setSearch] = useState("");
  const [inChatSearch, setInChatSearch] = useState("");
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
  // Realtime handler needs the latest active conversation without re-subscribing.
  const activeIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // P6: conversations + messages are TanStack server state. The send mutation
  // appends optimistically and invalidates on success; P1 realtime invalidates
  // the same keys when a new row is pushed (REST remains the source of truth).
  const queryClient = useQueryClient();
  const conversationsQuery = useConversationsQuery();
  const messagesQuery = useMessagesQuery(activeId);
  const sendMutation = useSendMessageMutation(currentUser.id || null);

  const conversations = conversationsQuery.data ?? EMPTY_CONVERSATIONS;
  const messages = messagesQuery.data ?? EMPTY_MESSAGES;
  const loading = conversationsQuery.isPending;
  const sending = sendMutation.isPending;

  // Auto-select the first conversation once the list loads (pre-P6
  // loadConversations() behavior). React's documented "adjust state during
  // render" pattern: conditional, same-component state — no effect, so the
  // mobile back button (listPaused) keeps showing the list.
  if (activeId === null && !listPaused && conversations.length > 0) {
    setActiveId(conversations[0].id);
  }

  // P1 realtime: receive new messages pushed by Supabase Postgres Changes.
  // REST remains the source of truth — realtime only triggers refetches, and
  // if it is unavailable (or disabled) the app behaves exactly as before.
  useEffect(() => {
    if (!session.user?.id) return;
    const unsub = wsService.on("message:new", (data: unknown) => {
      const evt = data as { conversationId?: string };
      if (!evt.conversationId) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
      if (evt.conversationId === activeIdRef.current) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.conversations.messages(evt.conversationId),
        });
      }
    });
    wsService.connect(session.user.id);
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.user?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendContent = (content: string, attachment?: { url: string; type: string }) => {
    if (!content.trim() || !activeId) return;
    playClickTick();
    setNewMessage("");
    sendMutation.mutate(
      { conversationId: activeId, content, attachment },
      {
        onError: (err) => {
          const statusErr = err as Error & { status?: number; code?: string };
          if (statusErr.status === 403 && statusErr.code === "CONVERSATION_BLOCKED") {
            void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
          }
          showToast("error", err.message || "خطا در ارسال پیام");
        },
      }
    );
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
        void sendContent(isImage ? "تصویر" : `فایل: ${file.name}`, {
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
        if (activeId) {
          queryClient.setQueryData(queryKeys.conversations.messages(activeId), []);
        }
        setClearTarget(false);
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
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
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all });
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
    if (diff < 3600000) return `${Math.floor(diff / 60000).toLocaleString("fa-IR")} دقیقه پیش`;
    if (diff < 86400000) return formatJalaliTime(date);
    return formatJalaliDate(date);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-bg text-text">
      <header className="shrink-0 border-b border-border bg-bg/85 backdrop-blur-xl">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <KarixoBrandLink size={28} />
            <span className="text-border-light">|</span>
            <Link
              href={session.user?.role === "specialist" ? "/specialist/dashboard" : "/client/dashboard"}
              className="flex items-center gap-2 text-xs font-medium text-text-muted transition-colors hover:text-text"
            >
              <ArrowRight size={16} />
              <span>بازگشت به میز کار</span>
            </Link>
            <span className="text-border-light">|</span>
            <div className="flex items-center gap-2 text-sm font-bold text-text">
              <MessageSquare size={16} className="text-accent" />
              <span className="hidden sm:inline">پیام‌رسان امن کاریکسو</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-xs text-success">
              <ShieldCheck size={14} />
              <span className="hidden sm:inline">تحت نظارت گاردین هوش مصنوعی</span>
            </span>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Conversation list */}
        <aside className={`${activeId ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-l border-border bg-surface-muted md:w-80`}>
          <div className="border-b border-border p-4">
            <div className="relative">
              <Search size={15} className="absolute top-1/2 right-3 -translate-y-1/2 text-text-faint" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی مکالمات..."
                className="w-full rounded-xl border border-border bg-surface py-2 pr-9 pl-3 text-xs text-text outline-none placeholder:text-text-faint focus:border-accent"
              aria-label="جستجوی مکالمات" />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-text-muted">در حال بارگذاری گفتگوها...</div>
            ) : filteredConvs.length === 0 ? (
              <div className="p-8 text-center text-xs text-text-muted">مکالمه‌ای یافت نشد</div>
            ) : (
              filteredConvs.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => {
                    playClickTick();
                    setListPaused(false);
                    setActiveId(conv.id);
                  }}
                  className={`flex w-full cursor-pointer items-start gap-3 border-b border-border p-4 text-right transition-all
                    ${activeId === conv.id ? "border-r-2 border-r-accent bg-surface" : "hover:bg-surface/60"}`}
                >
                  <div className="relative shrink-0">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-sm font-bold text-accent">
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
                      <span className="truncate text-xs font-bold text-text">{conv.participantName}</span>
                      <span className="mr-1 shrink-0 text-[10px] text-text-faint">
                        {formatTime(conv.lastMessageAt || new Date().toISOString())}
                      </span>
                    </div>
                    <p className="truncate text-xs text-text-muted">{conv.lastMessagePreview || "—"}</p>
                    <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                      {conv.relatedRequestTitle && (
                        <span className="max-w-[140px] truncate rounded-md bg-accent/10 px-2 py-0.5 text-[10px] text-accent">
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
        <main className={`${activeId ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col bg-bg`}>
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-text-muted">
              یک گفتگو را از لیست سمت راست انتخاب کنید
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="flex items-center justify-between border-b border-border bg-surface-muted px-5 py-3">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      setListPaused(true);
                      setActiveId(null);
                    }}
                    className="md:hidden p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400"
                    aria-label="بازگشت"
                  >
                    <ArrowRight size={18} />
                  </button>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-sm font-bold text-accent">
                    {activeConv.participantName[0]}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-text">{activeConv.participantName}</div>
                    <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                      <span>{activeConv.participantRole === "specialist" ? "متخصص تایید شده" : "کارفرما"}</span>
                      <span className="font-bold text-success">• پرداخت محافظت‌شده</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeConv.relatedRequestId && (
                    <Link
                      href={`/requests/${activeConv.relatedRequestId}`}
                      className="hidden items-center gap-1 rounded-xl border border-accent/20 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:text-accent-hover sm:inline-flex"
                    >
                      <CreditCard size={13} />
                      <span>مشاهده جزئیات سفارش</span>
                    </Link>
                  )}

                  <button
                    className="cursor-pointer rounded-xl p-2 text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
                    aria-label="تماس"
                    onClick={() => setCallOpen(true)}
                  >
                    <Phone size={17} aria-hidden="true" />
                  </button>
                  <div className="relative">
                    <button
                      className="cursor-pointer rounded-xl p-2 text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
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
                        <div className="absolute top-full left-0 z-20 mt-1 w-56 overflow-hidden rounded-2xl border border-border bg-surface shadow-elevated">
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setClearTarget(true);
                            }}
                            className="flex w-full items-center gap-3 px-4 py-2.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover"
                          >
                            <Trash2 size={14} />
                            پاک کردن گفتگو
                          </button>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setReportOpen(true);
                            }}
                            className="flex w-full items-center gap-3 px-4 py-2.5 text-xs text-text-secondary transition-colors hover:bg-surface-hover"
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
                            className="flex w-full items-center gap-3 px-4 py-2.5 text-xs text-danger transition-colors hover:bg-danger/10 disabled:opacity-50"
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
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%] ${
                          isMine
                            ? "rounded-tl-sm bg-accent text-white shadow-md shadow-accent/20"
                            : "rounded-tr-sm border border-border bg-surface text-text-secondary"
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
              <div className="border-t border-border bg-surface-muted p-4">
                <div className="flex items-center gap-2">
                  <button
                    className="shrink-0 cursor-pointer rounded-xl border border-border bg-surface p-2.5 text-text-muted transition-colors hover:border-border-light hover:text-text disabled:opacity-50"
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
                    className="min-h-11 flex-1 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent"
                  />
                  <Button
                    onClick={handleSend}
                    loading={sending}
                    disabled={!newMessage.trim() || activeConv.isBlocked}
                    size="sm"
                    className="cta-shine rounded-xl px-4 font-bold"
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
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/20 bg-accent/10 text-accent">
                <Phone size={24} />
              </div>
              <div>
                <div className="text-base font-bold text-text">{activeConv.participantName}</div>
                <div className="mt-1 text-sm font-bold text-info" dir="ltr">
                  {activeConv.counterpartPhone}
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <a href={`tel:${activeConv.counterpartPhone}`} className="flex-1">
                  <Button className="w-full">
                    <Phone size={14} className="ml-1" />
                    تماس مستقیم
                  </Button>
                </a>
                <Button variant="outline" onClick={() => void copyPhone(activeConv.counterpartPhone || "")}>
                  <Copy size={14} className="ml-1" />
                  کپی
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-warning/20 bg-warning/10 text-warning">
                <Ban size={24} />
              </div>
              <div>
                <div className="text-base font-bold text-text">اطلاعات تماس هنوز آزاد نشده است</div>
                <p className="mt-2 text-xs leading-relaxed text-text-muted">
                  اطلاعات تماس مستقیم فقط وقتی آزاد می‌شود که قرارداد، سیاست پرداخت و سیاست خدمت اجازه بدهند. پرداخت به‌تنهایی بلیت خرید تماس نیست.
                </p>
              </div>
              <Button variant="outline" className="w-full" onClick={() => setCallOpen(false)}>
                متوجه شدم
              </Button>
            </>
          )}
        </div>
      </Modal>

      {/* Report modal */}
      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="گزارش تخلف به داوری کاریکسو" size="md">
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-text-muted">
            لطفاً علت گزارش خود در مورد گفتگوی با {activeConv?.participantName} را شرح دهید.
          </p>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            rows={4}
            placeholder="شرح تخلف یا مشکل..."
            className="w-full resize-none rounded-xl border border-border bg-surface-muted px-4 py-3 text-xs text-text outline-none focus:border-accent"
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
