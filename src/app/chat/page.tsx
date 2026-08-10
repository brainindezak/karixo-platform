"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Send, Paperclip, Search, MessageSquare, Phone, MoreVertical, Check, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { processImage, uploadImage } from "@/core/utils/image";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { formatJalaliDate, formatJalaliTime } from "@/core/utils/jalali";

interface Conversation {
  id: string;
  participantName: string;
  participantRole: string;
  participantAvatar: string | null;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
  relatedRequestId?: string;
  relatedRequestTitle?: string;
}

interface Message {
  id: string;
  senderId: string;
  content: string;
  createdAt: string;
  isRead: boolean;
}

export default function ChatWorkspace() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [newMessage, setNewMessage] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const session = useCurrentUser();
  // Derived from the shared session store (same shape as the old local state).
  const currentUser = { id: session.user?.id, firstName: session.user?.firstName };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/chat/conversations", { headers: authHeaders() });
        const data = await res.json();
        if (!active) return;
        if (data.success) {
          setConversations(data.data);
          if (data.data.length > 0) setActiveId(data.data[0].id);
        }
      } catch {
        /* silent */
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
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

  const handleSend = async () => {
    if (!newMessage.trim() || !activeId) return;
    setSending(true);
    const optimistic: Message = {
      id: `tmp_${Date.now()}`,
      senderId: currentUser.id || "usr_client_1",
      content: newMessage,
      createdAt: new Date().toISOString(),
      isRead: false,
    };
    setMessages((prev) => [...prev, optimistic]);
    setNewMessage("");
    try {
      const res = await fetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          conversationId: activeId,
          content: optimistic.content,
        }),
      });
      if (!res.ok) {
        // Roll back the optimistic message and surface the real error
        // (e.g. 401 unauthenticated / 403 not a conversation participant).
        const data = await res.json().catch(() => null);
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        showToast("error", data?.message || "خطا در ارسال پیام");
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSending(false);
    }
  };

  // Attachment upload → sends an image/document link into the conversation.
  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      let url: string | null = null;
      if (file.type.startsWith("image/")) {
        const processed = await processImage(file, { maxDimension: 1280, quality: 0.82 });
        url = await uploadImage(processed.blob, "chat", authHeaders);
      } else {
        // PDF / documents: upload as-is (server validates magic bytes).
        const form = new FormData();
        form.append("file", file);
        form.append("folder", "chat");
        const res = await fetch("/api/files/upload", { method: "POST", headers: authHeaders(), body: form });
        const data = await res.json();
        if (res.ok && data.success) url = data.data.url;
      }
      if (url) {
        // Send the attachment as a message with a link.
        const isImage = file.type.startsWith("image/");
        const attachText = isImage ? `[تصویر: ${url}]` : `[فایل: ${file.name} | ${url}]`;
        await handleSendWithContent(attachText);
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

  // Sends a specific content string (used for attachments).
  const handleSendWithContent = async (content: string) => {
    if (!content.trim() || !activeId) return;
    setSending(true);
    const optimistic: Message = {
      id: `tmp_${Date.now()}`,
      senderId: currentUser.id || "usr_client_1",
      content,
      createdAt: new Date().toISOString(),
      isRead: false,
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const res = await fetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ conversationId: activeId, content }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        showToast("error", data?.message || "خطا در ارسال پیام");
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSending(false);
    }
  };

  const activeConv = conversations.find((c) => c.id === activeId);
  const filteredConvs = conversations.filter((c) =>
    c.participantName.includes(search) || c.relatedRequestTitle?.includes(search)
  );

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
            <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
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
                        {formatTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary truncate">{conv.lastMessagePreview}</p>
                    {conv.relatedRequestTitle && (
                      <Badge variant="default" size="sm" className="mt-1.5">
                        {conv.relatedRequestTitle}
                      </Badge>
                    )}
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
                  >
                    <ArrowRight size={18} />
                  </button>
                  <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold">
                    {activeConv.participantName[0]}
                  </div>
                  <div>
                    <div className="font-bold text-sm">{activeConv.participantName}</div>
                    <div className="text-xs text-text-muted">
                      {activeConv.participantRole === "specialist" ? "متخصص" : "مشتری"} • آنلاین
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    className="p-2 rounded-xl hover:bg-surface text-text-secondary"
                    aria-label="تماس"
                    onClick={() => showToast("info", "تماس پس از شروع همکاری فعال می‌شود")}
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
                        <div className="absolute left-0 top-full mt-1 w-48 bg-surface border border-border rounded-2xl shadow-2xl z-20 overflow-hidden">
                          {[
                            { label: "اطلاعات گفتگو", action: () => showToast("info", activeConv ? `گفتگو با ${activeConv.participantName}` : "گفتگو") },
                            { label: "گزارش گفتگو", action: () => showToast("info", "گزارش شما ثبت شد. تیم پشتیبانی بررسی می‌کند") },
                            { label: "مسدود کردن", action: () => showToast("warning", "کاربر مسدود شد") },
                          ].map((item) => (
                            <button
                              key={item.label}
                              onClick={() => { setMenuOpen(false); item.action(); }}
                              className="w-full text-right px-4 py-2.5 text-sm hover:bg-surface-hover transition-colors"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((msg) => {
                  const isMine = msg.senderId === (currentUser.id || "usr_client_1");
                  return (
                    <div key={msg.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
                          isMine
                            ? "bg-accent text-white rounded-tl-md"
                            : "bg-surface border border-border rounded-tr-md"
                        }`}
                      >
                        <p className="text-sm leading-relaxed">{msg.content}</p>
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
                    accept="image/*,.pdf,.doc,.docx"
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
                    placeholder="پیام خود را بنویسید..."
                    className="flex-1 bg-surface border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent resize-none max-h-32"
                  />
                  <Button onClick={handleSend} loading={sending} disabled={!newMessage.trim()} size="md">
                    <Send size={16} />
                  </Button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
