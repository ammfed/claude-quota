import type { PanelProps, PanelQuotaProvider, PanelQuotaSnapshot, PanelQuotaWindow } from "@infinitary/contracts";
import { Empty, MicroLabel } from "@infinitary/ui";
import { useEffect, useMemo, useState } from "react";
import { corner, RefreshButton } from "./refresh";

// The three windows shown for each account, in this order.
const ROWS: { id: string; label: string }[] = [
  { id: "five_hour", label: "5 hours" },
  { id: "seven_day", label: "All models" },
  { id: "model:fable", label: "Fable" },
];

function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function used(w: PanelQuotaWindow | undefined): number | undefined {
  return typeof w?.percentRemaining === "number" ? Math.min(100, Math.max(0, 100 - w.percentRemaining)) : undefined;
}

function fillColor(w: PanelQuotaWindow | undefined, stale: boolean): string {
  if (stale) return "var(--fg-3)";
  if (typeof w?.percentRemaining === "number" && w.percentRemaining <= 10) return "var(--danger)";
  if (w?.pace === "ahead") return "var(--warn)";
  return "var(--accent)";
}

// The captain's names for the two Claude accounts, by the number the app gives them.
const NAMES: Record<string, string> = { "Account 1": "Personal", "Account 2": "Work" };

function nameOf(p: PanelQuotaProvider): string {
  return (p.accountLabel && NAMES[p.accountLabel]) || p.accountLabel || p.label;
}

function verdict(p: PanelQuotaProvider, now: number): string | null {
  if (p.windows.length > 0) return p.stale && p.measuredAt ? `as of ${span(now - p.measuredAt)} ago` : null;
  if (p.status === "auth_required") return "Sign in again";
  return p.detail ?? "Not read this time";
}

const mono = { fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" } as const;

export default function Panel({ reads, rail, settings }: PanelProps) {
  const [snapshot, setSnapshot] = useState<PanelQuotaSnapshot>(null);
  const [now, setNow] = useState(() => Date.now());
  // Raised by the Refresh button: a new subscription takes the snapshot the fresh read leaves.
  const [round, setRound] = useState(0);
  const [reading, setReading] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  useEffect(() => reads.subscribe("quota.snapshot", setSnapshot), [reads, round]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const accounts = useMemo(() => (snapshot?.providers ?? []).filter((p) => p.provider === "claude"), [snapshot]);

  useEffect(() => {
    if (!rail) return;
    const parts = accounts.flatMap((p) => {
      const u = used(p.windows.find((w) => w.id === "five_hour"));
      return u === undefined ? [] : [{ text: `${nameOf(p)} ${Math.round(u)}%`.slice(0, 32), strong: u >= 90 }];
    });
    rail.summarize(parts.length ? parts.slice(0, 3) : null);
  }, [rail, accounts]);

  // Asks the app for a fresh usage read of every signed-in account, as Settings' Refresh does.
  const refresh = async () => {
    setNow(Date.now());
    setRefused(null);
    if (!settings) {
      setRound((n) => n + 1);
      return;
    }
    setReading(true);
    const result = await settings.change("refresh-usage", {}).catch((e: unknown) => ({ ok: false as const, text: String(e) }));
    setReading(false);
    if (!result.ok) setRefused(result.text);
    setRound((n) => n + 1);
  };

  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
      <div style={corner}>
        <RefreshButton onClick={() => void refresh()} off={reading} label={reading ? "Reading usage" : "Refresh"} />
      </div>
      {accounts.length === 0 && <Empty>No quota reading yet</Empty>}
      {accounts.map((p, i) => {
        const note = verdict(p, now);
        return (
          <div key={p.accountLabel ?? `${p.label}-${i}`} style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
            <MicroLabel>{nameOf(p)}</MicroLabel>
            {p.windows.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "auto 1fr 36px 64px", alignItems: "center", gap: "var(--space-1) var(--space-2)" }}>
                {ROWS.map((r) => {
                  const w = p.windows.find((x) => x.id === r.id);
                  const u = used(w);
                  return (
                    <div key={r.id} style={{ display: "contents" }}>
                      <span style={{ color: "var(--fg-2)", fontSize: "var(--text-xs)" }}>{r.label}</span>
                      <div style={{ height: 4, borderRadius: "var(--radius-pill)", background: "var(--bg-3)", overflow: "hidden" }}>
                        {u !== undefined && <div style={{ width: `${u}%`, height: "100%", background: fillColor(w, p.stale) }} />}
                      </div>
                      <span style={{ ...mono, color: p.stale ? "var(--fg-3)" : "var(--fg-1)", textAlign: "right" }}>
                        {u === undefined ? "–" : `${Math.round(u)}%`}
                      </span>
                      <span style={{ ...mono, color: "var(--fg-3)", textAlign: "right" }}>
                        {w?.resetsAtMs ? span(w.resetsAtMs - now) : "–"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {note && <span style={{ ...mono, color: p.stale ? "var(--warn)" : "var(--fg-3)" }}>{note}</span>}
          </div>
        );
      })}
      {refused && <span style={{ ...mono, color: "var(--fg-3)" }}>{refused}</span>}
    </div>
  );
}
