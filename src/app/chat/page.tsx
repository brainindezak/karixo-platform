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
  UserRound,
  Trash2,
  Flag,
  Ban,
  Unlock,
  FileText,
  Copy,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { formatJalaliDate, formatJalaliTime } from "@/core/utils/jalali";

// ─── KARIXO CHAT WORKSPACE ─────────────────────────────────────────────────
// Attachments (image preview / file download), conversation actions
// (profile, search, clear, report, block) and an in-app call workflow —
// the phone reveals the counterpart's number only after payment unlocks.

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
  // Derived from the shared session store (same shape as the old local state).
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
        // Refresh unread/preview state.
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

  // Attachment upload → optimized image (WebP) or raw PDF/doc → message.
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
    <div className="h-screen flex flex-col bg-bg overflow-hidden">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface shrink-0">
        <div className="px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href={session.user?.role === "specialist" ? "/specialist/dashboard" : "/client/dashboard"}
              className="flex items-center gap-2 text-sm text-text-secondary hover:text-text"
            >
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold text-sm flex items-center gap-2">
              <MessageSquare size={16} />
              پیام‌ها
            </h1>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Conversation list */}
        <aside className={`${activeId ? "hidden md:flex" : "flex"} flex-col w-full md:w-80 border-l border-surface shrink-0`}>
          <div className="p-4 border-b border-surface">
            <div className="relative">
              <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی مکالمات..."
                className="w-full bg-surface border border-border rounded-xl pr-9 pl-3 py-2 text-sm outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-4 text-center text-sm text-text-muted">در حال بارگذاری...</div>
            ) : filteredConvs.length === 0 ? (
              <EmptyState icon={<MessageSquare size={40} />} title="مکالمه‌ای یافت نشد" />
            ) : (
              filteredConvs.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => setActiveId(conv.id)}
                  className={`w-full flex items-start gap-3 p-4 text-right border-b border-surface transition-colors
                    ${activeId === conv.id ? "bg-surface" : "hover:bg-surface/60"}`}
                >
                  <div className="relative shrink-0">
                    <div className="w-11 h-11 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold">
                      {conv.participantName[0]}
                    </div>
                    {conv.unreadCount > 0 && (
                      <span className="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-danger text-white text-[10px] font-bold flex items-center justify-center">
                        {conv.unreadCount.toLocaleString("fa-IR")}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-sm truncate">{conv.participantName}</span>
                      <span className="text-[10px] text-text-muted shrink-0 mr-2">
                        {formatTime(conv.lastMessageAt || new Date().toISOString())}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary truncate">{conv.lastMessagePreview || "—"}</p>
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      {conv.relatedRequestTitle && (
                        <Badge variant="default" size="sm" className="max-w-full truncate">
                          {conv.relatedRequestTitle}
                        </Badge>
                      )}
                      {conv.isBlocked && (
                        <Badge variant="danger" size="sm">مسدود</Badge>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Chat area */}
        <main className={`${activeId ? "flex" : "hidden md:flex"} flex-col flex-1 min-w-0`}>
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center">
              <EmptyState icon={<MessageSquare size={40} />}
                title="مکالمه‌ای انتخاب نشده"
                description="یک مکالمه از لیست کناری انتخاب کنید"
              />
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-surface bg-bg">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setActiveId(null)}
                    className="md:hidden p-1.5 rounded-lg hover:bg-surface"
                    aria-label="بازگشت به لیست"
                  >
                    <ArrowRight size={18} />
                  </button>
                  <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold">
                    {activeConv.participantName[0]}
                  </div>
                  <div>
                    <div className="font-bold text-sm">{activeConv.participantName}</div>
                    <div className="text-xs text-text-muted">
                      {activeConv.participantRole === "specialist" ? "متخصص" : "مشتری"}
                      {activeConv.isBlocked ? " • مسدود" : " • آنلاین"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {/* In-app call workflow */}
                  <button
                    className="p-2 rounded-xl hover:bg-surface text-text-secondary"
                    aria-label="تماس"
                    onClick={() => setCallOpen(true)}
                  >
                    <Phone size={18} aria-hidden="true" />
                  </button>
                  <div className="relative">
                    <button
                      className="p-2 rounded-xl hover:bg-surface text-text-secondary"
                      aria-label="گزینه‌های گفتگو"
                      aria-expanded={menuOpen}
                      onClick={() => setMenuOpen((v) => !v)}
                    >
                      <MoreVertical size={18} aria-hidden="true" />
                    </button>
                    {menuOpen && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                        <div className="absolute left-0 top-full mt-1 w-56 bg-surface border border-border rounded-2xl shadow-2xl z-20 overflow-hidden">
                          <Link
                            href={
                              activeConv.participantRole === "specialist" && activeConv.counterpartProfileId
                                ? `/specialists/${activeConv.counterpartProfileId}`
                                : activeConv.relatedRequestId
                                ? `/requests/${activeConv.relatedRequestId}`
                                : "#"
                            }
                            onClick={() => setMenuOpen(false)}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-hover transition-colors"
                          >
                            <UserRound size={16} aria-hidden="true" />
                            مشاهده پروفایل
                          </Link>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setInChatSearch("");
                              // Focus the search box after a tick.
                              setTimeout(() => {
                                document.getElementById("in-chat-search")?.focus();
                              }, 50);
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-hover transition-colors"
                          >
                            <Search size={16} aria-hidden="true" />
                            جستجو در گفتگو
                          </button>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setClearTarget(true);
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-hover transition-colors"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                            پاک کردن گفتگو
                          </button>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              setReportOpen(true);
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-hover transition-colors"
                          >
                            <Flag size={16} aria-hidden="true" />
                            گزارش مشکل
                          </button>
                          <button
                            onClick={() => {
                              setMenuOpen(false);
                              void handleBlock();
                            }}
                            disabled={blocking}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-danger hover:bg-surface-hover transition-colors disabled:opacity-50"
                          >
                            {activeConv.isBlocked ? (
                              <>
                                <Unlock size={16} aria-hidden="true" />
                                رفع مسدودیت
                              </>
                            ) : (
                              <>
                                <Ban size={16} aria-hidden="true" />
                                مسدود کردن کاربر
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* In-chat search bar */}
              {inChatSearch.trim() !== "" || (
                <div className={`px-4 pt-2 ${inChatSearch ? "" : "hidden"}`}>
                  <div className="relative">
                    <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
                    <input
                      id="in-chat-search"
                      value={inChatSearch}
                      onChange={(e) => setInChatSearch(e.target.value)}
                      placeholder="جستجو در پیام‌های این گفتگو..."
                      className="w-full bg-surface border border-border rounded-xl pr-9 pl-3 py-1.5 text-xs outline-none focus:border-accent"
                    />
                    <button
                      onClick={() => setInChatSearch("")}
                      className="absolute left-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text"
                      aria-label="بستن جستجو"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {inChatSearch.trim() !== "" && (
                    <p className="text-[10px] text-text-muted mt-1">
                      {filteredMessages.length.toLocaleString("fa-IR")} پیام یافت شد
                    </p>
                  )}
                </div>
              )}

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {filteredMessages.map((msg) => {
                  const isMine = msg.senderId === (currentUser.id || "usr_client_1");
                  const isImage = msg.attachmentType?.startsWith("image/");
                  return (
                    <div key={msg.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
                          isMine
                            ? "bg-accent text-white rounded-tl-md"
                            : "bg-surface border border-border rounded-tr-md"
                        }`}
                      >
                        {msg.attachmentUrl && isImage && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={msg.attachmentUrl}
                            alt={msg.content}
                            className="rounded-xl max-h-64 w-auto mb-2 cursor-pointer"
                            onClick={() => window.open(msg.attachmentUrl || "", "_blank")}
                          />
                        )}
                        {msg.attachmentUrl && !isImage && (
                          <a
                            href={msg.attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className={`flex items-center gap-2 mb-1.5 text-xs underline underline-offset-2 ${
                              isMine ? "text-white/90" : "text-accent"
                            }`}
                          >
                            <FileText size={14} />
                            {msg.content}
                          </a>
                        )}
                        {!msg.attachmentUrl && (
                          <p className="text-sm leading-relaxed break-words">{msg.content}</p>
                        )}
                        <div className="flex items-center gap-1 justify-start mt-1 opacity-70">
                          <span className="text-[10px]">
                            {formatJalaliTime(msg.createdAt)}
                          </span>
                          {isMine && (msg.isRead ? <CheckCheck size={12} /> : <Check size={12} />)}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div className="border-t border-surface p-4 bg-bg">
                <div className="flex items-end gap-2">
                  <button
                    className="p-2.5 rounded-xl hover:bg-surface text-text-secondary shrink-0 disabled:opacity-50"
                    aria-label="پیوست فایل"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploading ? <span className="animate-spin inline-block">◌</span> : <Paperclip size={18} aria-hidden="true" />}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={handleAttachment}
                  />
                  <textarea
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    rows={1}
                    placeholder={activeConv.isBlocked ? "این گفتگو مسدود شده است" : "پیام خود را بنویسید..."}
                    disabled={activeConv.isBlocked}
                    className="flex-1 bg-surface border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent resize-none max-h-32 disabled:opacity-60"
                  />
                  <Button onClick={handleSend} loading={sending} disabled={!newMessage.trim() || activeConv.isBlocked} size="md">
                    <Send size={16} />
                  </Button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {/* Call modal — in-app calling workflow */}
      <Modal open={callOpen} onClose={() => setCallOpen(false)} title="تماس" size="sm">
        <div className="text-center space-y-4 py-2">
          {activeConv?.contactUnlocked && activeConv.counterpartPhone ? (
            <>
              <div className="w-16 h-16 mx-auto rounded-full bg-accent/20 flex items-center justify-center text-accent">
                <Phone size={26} />
              </div>
              <div>
                <div className="font-bold">{activeConv.participantName}</div>
                <div className="text-sm text-text-secondary mt-1" dir="ltr">
                  {activeConv.counterpartPhone}
                </div>
              </div>
              <div className="flex gap-2">
                <a href={`tel:${activeConv.counterpartPhone}`} className="flex-1">
                  <Button className="w-full">
                    <Phone size={14} />
                    شروع تماس
                  </Button>
                </a>
                <Button variant="outline" onClick={() => void copyPhone(activeConv.counterpartPhone || "")}>
                  <Copy size={14} />
                  کپی شماره
                </Button>
              </div>
              <p className="text-[10px] text-text-muted">
                تماس از طریق تلفن همراه دستگاه شما برقرار می‌شود
              </p>
            </>
          ) : (
            <>
              <div className="w-16 h-16 mx-auto rounded-full bg-warning/10 flex items-center justify-center text-warning">
                <Ban size={26} />
              </div>
              <div>
                <div className="font-bold">تماس هنوز فعال نیست</div>
                <p className="text-xs text-text-secondary leading-relaxed mt-2">
                  اطلاعات تماس پس از تایید پرداخت پروژه و شروع همکاری آزاد می‌شود.
                  در این مرحله می‌توانید از طریق گفتگو در ارتباط باشید.
                </p>
              </div>
              <Button variant="outline" className="w-full" onClick={() => setCallOpen(false)}>
                فهمیدم
              </Button>
            </>
          )}
        </div>
      </Modal>

      {/* Report modal */}
      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="گزارش مشکل در گفتگو" size="md">
        <div className="space-y-4">
          <p className="text-sm text-text-secondary leading-relaxed">
            مشکل خود با {activeConv?.participantName} را شرح دهید. تیم پشتیبانی گزارش شما را بررسی
            و در صورت نیاز اقدام می‌کند.
          </p>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            rows={4}
            placeholder="شرح مشکل (حداقل ۵ کاراکتر)..."
            className="w-full bg-bg border border-border rounded-xl px-4 py-3 text-sm outline-none focus:border-accent resize-none"
          />
          <div className="flex gap-2">
            <Button className="flex-1" loading={reporting} onClick={handleReport}>
              <Flag size={14} />
              ثبت گزارش
            </Button>
            <Button variant="outline" onClick={() => setReportOpen(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={clearTarget}
        onClose={() => setClearTarget(false)}
        onConfirm={handleClear}
        loading={clearing}
        title="پاک کردن گفتگو"
        description="تمام پیام‌های این گفتگو برای هر دو طرف حذف می‌شود. این عمل قابل بازگشت نیست."
        confirmText="پاک کردن گفتگو"
        variant="danger"
      />
    </div>
  );
}
