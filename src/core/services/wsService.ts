// ─── KARIXO WEBSOCKET SERVICE ────────────────────────────────────────────
// Mock WebSocket implementation for real-time features.
// In production, replace with actual WebSocket connection.

import { showToast } from "@/components/ui/Toast";

type MessageHandler = (data: unknown) => void;
type ErrorHandler = (error: Error) => void;

class MockWebSocket {
  private static instance: MockWebSocket | null = null;
  private listeners: Map<string, Set<MessageHandler>> = new Map();
  private errorListeners: Set<ErrorHandler> = new Set();
  private mockInterval: ReturnType<typeof setInterval> | null = null;

  constructor(private userId: string) {
    this.startMock();
  }

  private startMock() {
    this.pushMock("welcome", { message: "به چت کاریکسو خوش آمدید!" });
    this.mockInterval = setInterval(() => {
      if (Math.random() > 0.7) {
        this.pushMock("typing", { from: `mock_${Math.floor(Math.random() * 1000)}` });
      }
    }, 5000 + Math.random() * 10000);
  }

  on(type: string, handler: MessageHandler): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)?.add(handler);
    return () => this.listeners.get(type)?.delete(handler);
  }

  off(type: string, handler: MessageHandler) {
    this.listeners.get(type)?.delete(handler);
  }

  onError(handler: ErrorHandler): () => void {
    this.errorListeners.add(handler);
    return () => this.errorListeners.delete(handler);
  }

  send(type: string, data: unknown) {
    this.mockQueue.push({ type, data });
    this.pushMock(type, data);
  }

  private mockQueue: Array<{ type: string; data: unknown }> = [];

  private pushMock(type: string, data: unknown) {
    const handlers = this.listeners.get(type);
    if (handlers) {
      handlers.forEach((h) => h(data));
    }
  }

  close() {
    if (this.mockInterval) {
      clearInterval(this.mockInterval);
      this.mockInterval = null;
    }
    this.listeners.clear();
    this.errorListeners.clear();
    this.mockQueue = [];
  }

  static getInstance(userId: string): MockWebSocket {
    if (!MockWebSocket.instance) {
      MockWebSocket.instance = new MockWebSocket(userId);
    }
    return MockWebSocket.instance;
  }

  static closeInstance() {
    MockWebSocket.instance?.close();
    MockWebSocket.instance = null;
  }
}

// Unified WebSocket service
class WsService {
  private socket: MockWebSocket | null = null;
  private userId: string = "";

  connect(userId: string) {
    this.userId = userId;
    this.socket = MockWebSocket.getInstance(userId);
  }

  on(type: string, handler: MessageHandler): () => void {
    return this.socket?.on(type, handler) || (() => {});
  }

  send(type: string, data: unknown) {
    this.socket?.send(type, data);
  }

  close() {
    this.socket?.close();
    this.socket = null;
  }
}

export const wsService = new WsService();
