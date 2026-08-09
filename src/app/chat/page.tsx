"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, Send, Paperclip, Search, MessageSquare, Phone, MoreVertical, Check, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ToastContainer } from "@/components/ui/Toast";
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
  const [currentUser, setCurrentUser] = useState<{ id?: string; firstName?: string }>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stored = localStorage.getItem("karixo_user");
    if (stored) setCurrentUser(JSON.parse(stored));
    fetchConversations();
  }, []);

  useEffect(() => {
    if (activeId) fetchMessages(activeId);
  }, [activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const fetchConversations = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/chat/conversations");
      const data = await res.json();
      if (data.success) {
        setConversations(data.data);
        if (data.data.length > 0) setActiveId(data.data[0].id);
      }
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  };

  const fetchMessages = async (convId: string) => {
    try {
      const res = await fetch(`/api/chat/messages?conversationId=${convId}`);
      const data = await res.json();
      if (data.success) setMessages(data.data);
    } catch {
      /* silent */
    }
  };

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
      await fetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeId,
          content: optimistic.content,
          senderId: currentUser.id || "usr_client_1",
        }),
      });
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
    <div className="h-screen flex flex-col bg-[#09090b] overflow-hidden">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] shrink-0">
        <div className="px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold text-sm flex items-center gap-2">
              <MessageSquare size={16} />
              پیام‌ها
            </h1>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Conversation list */}
        <aside className={`${activeId ? "hidden md:flex" : "flex"} flex-col w-full md:w-80 border-l border-[#18181b] shrink-0`}>
          <div className="p-4 border-b border-[#18181b]">
            <div className="relative">
              <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717a]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی مکالمات..."
                className="w-full bg-[#18181b] border border-[#27272a] rounded-xl pr-9 pl-3 py-2 text-sm outline-none focus:border-[#3b82f6]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-4 text-center text-sm text-[#71717a]">در حال بارگذاری...</div>
            ) : filteredConvs.length === 0 ? (
              <EmptyState icon="💬" title="مکالمه‌ای یافت نشد" />
            ) : (
              filteredConvs.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => setActiveId(conv.id)}
                  className={`w-full flex items-start gap-3 p-4 text-right border-b border-[#18181b] transition-colors
                    ${activeId === conv.id ? "bg-[#18181b]" : "hover:bg-[#18181b]/60"}`}
                >
                  <div className="relative shrink-0">
                    <div className="w-11 h-11 rounded-full bg-[#3b82f6]/20 flex items-center justify-center text-[#3b82f6] font-bold">
                      {conv.participantName[0]}
                    </div>
                    {conv.unreadCount > 0 && (
                      <span className="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-[#ef4444] text-white text-[10px] font-bold flex items-center justify-center">
                        {conv.unreadCount.toLocaleString("fa-IR")}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-sm truncate">{conv.participantName}</span>
                      <span className="text-[10px] text-[#71717a] shrink-0 mr-2">
                        {formatTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#a1a1aa] truncate">{conv.lastMessagePreview}</p>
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
              <EmptyState
                icon="💬"
                title="مکالمه‌ای انتخاب نشده"
                description="یک مکالمه از لیست کناری انتخاب کنید"
              />
            </div>
          ) : (
            <>
              {/* Chat header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#18181b] bg-[#09090b]">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setActiveId(null)}
                    className="md:hidden p-1.5 rounded-lg hover:bg-[#18181b]"
                  >
                    <ArrowRight size={18} />
                  </button>
                  <div className="w-10 h-10 rounded-full bg-[#3b82f6]/20 flex items-center justify-center text-[#3b82f6] font-bold">
                    {activeConv.participantName[0]}
                  </div>
                  <div>
                    <div className="font-bold text-sm">{activeConv.participantName}</div>
                    <div className="text-xs text-[#71717a]">
                      {activeConv.participantRole === "specialist" ? "متخصص" : "مشتری"} • آنلاین
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button className="p-2 rounded-xl hover:bg-[#18181b] text-[#a1a1aa]">
                    <Phone size={18} />
                  </button>
                  <button className="p-2 rounded-xl hover:bg-[#18181b] text-[#a1a1aa]">
                    <MoreVertical size={18} />
                  </button>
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
                            ? "bg-[#3b82f6] text-white rounded-tl-md"
                            : "bg-[#18181b] border border-[#27272a] rounded-tr-md"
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
              <div className="border-t border-[#18181b] p-4 bg-[#09090b]">
                <div className="flex items-end gap-2">
                  <button className="p-2.5 rounded-xl hover:bg-[#18181b] text-[#a1a1aa] shrink-0">
                    <Paperclip size={18} />
                  </button>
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
                    className="flex-1 bg-[#18181b] border border-[#27272a] rounded-xl px-4 py-2.5 text-sm outline-none focus:border-[#3b82f6] resize-none max-h-32"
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
