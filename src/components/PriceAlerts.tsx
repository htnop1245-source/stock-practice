"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiFailure, BTN_GHOST, BTN_PRIMARY, ErrorNote, INPUT, NeedSetup, timeText } from "./ai/shared";

export type AlertItem = {
  id: string;
  code: string;
  name: string;
  direction: "above" | "below";
  price: number;
  note: string;
  active: boolean;
  createdAt: string;
  triggeredAt: string | null;
  triggeredPrice: number | null;
  lastError: string | null;
};

export type AlertPreset = { label: string; price: number; direction: "above" | "below" };

export function AlertRow({ a, onDelete, showStock }: { a: AlertItem; onDelete: () => void; showStock?: boolean }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <div>
        {showStock && (
          <a href={`/stock/${a.code}`} className="mr-2 font-medium hover:underline">
            {a.name} <span className="tabular text-muted">{a.code}</span>
          </a>
        )}
        <span className={a.direction === "above" ? "text-up" : "text-down"}>{a.direction === "above" ? "漲到" : "跌到"}</span>
        <span className="tabular ml-1 font-semibold">{a.price}</span>
        {a.note && <span className="ml-2 text-xs text-muted">{a.note}</span>}
        <div className="text-xs text-muted">
          {a.active
            ? `監控中 · ${timeText(a.createdAt)} 建立`
            : `已於 ${a.triggeredAt ? timeText(a.triggeredAt) : "—"} 通知（成交價 ${a.triggeredPrice ?? "—"}）`}
          {a.lastError && <span className="ml-2 text-warn">發送失敗：{a.lastError}</span>}
        </div>
      </div>
      <button type="button" className={BTN_GHOST} onClick={onDelete}>
        刪除
      </button>
    </li>
  );
}

/** 個股頁的到價通知：可一鍵帶入進場價、停利、停損 */
export default function PriceAlerts({
  code,
  close,
  hasNotify,
  presets,
}: {
  code: string;
  close: number;
  hasNotify: boolean;
  presets: AlertPreset[];
}) {
  const [items, setItems] = useState<AlertItem[]>([]);
  const [direction, setDirection] = useState<"above" | "below">("below");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needSetup, setNeedSetup] = useState(!hasNotify);

  const load = useCallback(async () => {
    const res = await api<{ items: AlertItem[] }>(`/api/alerts?code=${encodeURIComponent(code)}`);
    setItems(res.items);
  }, [code]);

  useEffect(() => {
    if (!hasNotify) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 掛載後向 API 讀取清單
    load().catch(() => {});
  }, [hasNotify, load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/api/alerts", { method: "POST", body: JSON.stringify({ code, direction, price: Number(price), note }) });
      setPrice("");
      setNote("");
      await load();
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "NO_NOTIFY") setNeedSetup(true);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    await api(`/api/alerts/${id}`, { method: "DELETE" }).catch(() => {});
    await load().catch(() => {});
  }

  if (needSetup) return <NeedSetup kind="notify" />;

  return (
    <div className="space-y-3">
      {presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted">快速帶入：</span>
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setPrice(String(p.price));
                setDirection(p.direction);
                setNote(p.label);
              }}
              className="rounded-full border border-border px-2.5 py-1 transition-colors hover:border-border-strong"
            >
              {p.label} <span className="tabular">{p.price}</span>
            </button>
          ))}
        </div>
      )}
      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={`dir-${code}`} className="mb-1 block text-xs text-muted">條件</label>
          <select
            id={`dir-${code}`}
            className={`${INPUT} w-auto`}
            value={direction}
            onChange={(e) => setDirection(e.target.value as "above" | "below")}
          >
            <option value="below">跌到（含）以下</option>
            <option value="above">漲到（含）以上</option>
          </select>
        </div>
        <div>
          <label htmlFor={`price-${code}`} className="mb-1 block text-xs text-muted">價格（現價 {close}）</label>
          <input
            id={`price-${code}`}
            className={`${INPUT} w-32`}
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </div>
        <div className="min-w-40 flex-1">
          <label htmlFor={`note-${code}`} className="mb-1 block text-xs text-muted">備註（選填）</label>
          <input id={`note-${code}`} className={INPUT} maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <button type="submit" className={BTN_PRIMARY} disabled={saving || !price}>
          {saving ? "建立中…" : "建立通知"}
        </button>
      </form>
      {error && <ErrorNote message={error} />}
      {items.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {items.map((a) => (
            <AlertRow key={a.id} a={a} onDelete={() => void remove(a.id)} />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        交易時段（週一至週五 09:00–13:35）每分鐘檢查一次，到價後透過你的 Telegram / Discord 通知，每筆只通知一次。
      </p>
    </div>
  );
}
