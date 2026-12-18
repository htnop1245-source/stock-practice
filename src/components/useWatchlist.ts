"use client";

import { useSyncExternalStore } from "react";
import type { Subscription } from "@/lib/subscriptions";

// 訂閱清單：資料存在 MongoDB（透過 /api/subscriptions），這裡是前端的共用狀態。
// 所有使用此 hook 的元件共用同一份資料；按 ☆ 時先更新畫面，再送到伺服器（失敗會還原）。
// 舊版存在 localStorage 的自選股，第一次載入時會自動匯入到訂閱清單。

const LEGACY_KEY = "stock-practice:watchlist";

type State = {
  items: Subscription[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
};

let state: State = { items: [], status: "idle", error: null };
const SERVER_STATE: State = state;
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body as T;
}

/** 其他分頁修改訂閱後，通知這個分頁重新載入 */
function notifyOtherTabs() {
  channel?.postMessage("changed");
}

async function load() {
  if (state.status === "idle") setState({ status: "loading" });
  try {
    let items = (await request<{ items: Subscription[] }>("/api/subscriptions")).items;
    const legacy = readLegacy();
    if (legacy.length > 0) {
      items = (
        await request<{ items: Subscription[] }>("/api/subscriptions", {
          method: "POST",
          body: JSON.stringify({ codes: legacy }),
        })
      ).items;
      localStorage.removeItem(LEGACY_KEY);
    }
    setState({ items, status: "ready", error: null });
  } catch (error) {
    setState({ status: "error", error: error instanceof Error ? error.message : String(error) });
  }
}

function readLegacy(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((c) => typeof c === "string").slice(0, 200) : [];
  } catch {
    return [];
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (state.status === "idle") void load();
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("stock-practice:subscriptions");
    channel.onmessage = () => void load();
  }
  return () => {
    listeners.delete(listener);
  };
}

const placeholder = (code: string, name?: string): Subscription => ({
  code,
  name: name ?? code,
  market: "",
  addedAt: new Date().toISOString(),
  addedPrice: null,
  targetPrice: null,
  note: "",
  quote: null,
});

async function add(code: string, name?: string, extra?: { targetPrice?: number | null; note?: string }) {
  const before = state.items;
  if (before.some((s) => s.code === code)) return;
  setState({ items: [placeholder(code, name), ...before], error: null });
  try {
    const { items } = await request<{ items: Subscription[] }>("/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({ code, ...extra }),
    });
    setState({ items, status: "ready" });
    notifyOtherTabs();
  } catch (error) {
    setState({ items: before, error: `訂閱 ${code} 失敗：${error instanceof Error ? error.message : error}` });
  }
}

async function remove(code: string) {
  const before = state.items;
  setState({ items: before.filter((s) => s.code !== code), error: null });
  try {
    await request(`/api/subscriptions/${encodeURIComponent(code)}`, { method: "DELETE" });
    notifyOtherTabs();
  } catch (error) {
    setState({ items: before, error: `取消訂閱 ${code} 失敗：${error instanceof Error ? error.message : error}` });
  }
}

async function update(code: string, patch: { targetPrice?: number | null; note?: string }) {
  const before = state.items;
  setState({ items: before.map((s) => (s.code === code ? { ...s, ...patch } : s)), error: null });
  try {
    await request(`/api/subscriptions/${encodeURIComponent(code)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    notifyOtherTabs();
  } catch (error) {
    setState({ items: before, error: `儲存 ${code} 失敗：${error instanceof Error ? error.message : error}` });
    throw error;
  }
}

const getSnapshot = () => state;
const getServerSnapshot = () => SERVER_STATE;

export function useWatchlist() {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const list = s.items.map((i) => i.code);
  return {
    items: s.items,
    list,
    status: s.status,
    error: s.error,
    has: (code: string) => list.includes(code),
    toggle: (code: string, name?: string) =>
      list.includes(code) ? void remove(code) : void add(code, name),
    add,
    remove,
    update,
    reload: load,
  };
}
