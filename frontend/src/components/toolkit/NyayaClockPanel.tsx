"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldAlert,
  Timer,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { calculateLimitation, type LimitationResponse } from "@/lib/api";

type LimitationTrackId =
  | "ni_act_138"
  | "bnss_187_default_bail"
  | "bnss_173_efir"
  | "consumer_cpa69"
  | "appeal_limitation";

interface LimitationTrackMeta {
  id: LimitationTrackId;
  title: string;
  statute: string;
  triggerLabel: string;
  triggerHint: string;
  showSecondaryDate?: boolean;
  secondaryLabel?: string;
  secondaryHint?: string;
  showOffenceToggle?: boolean;
}

const LIMITATION_TRACKS: LimitationTrackMeta[] = [
  {
    id: "ni_act_138",
    title: "NI Act § 138 Cheque Bounce",
    statute: "NI Act § 138 / 142",
    triggerLabel: "Bank Return Memo Receipt Date",
    triggerHint: "Date you received the dishonour memo from your bank",
    showSecondaryDate: true,
    secondaryLabel: "Notice Delivery Date (Optional)",
    secondaryHint: "Date drawer received the § 138(b) demand notice (for exact 15-day cure expiry)",
  },
  {
    id: "bnss_187_default_bail",
    title: "BNSS § 187 Default Bail",
    statute: "BNSS § 187(2)/(3)",
    triggerLabel: "First Judicial Remand Date",
    triggerHint: "Date the Magistrate first remanded the accused to custody",
    showOffenceToggle: true,
  },
  {
    id: "bnss_173_efir",
    title: "BNSS § 173 e-FIR Clock",
    statute: "BNSS § 173(1)(ii)",
    triggerLabel: "e-FIR Submission Date",
    triggerHint: "Date information was submitted electronically to the police portal",
  },
  {
    id: "consumer_cpa69",
    title: "Consumer Complaint",
    statute: "CPA 2019 § 69",
    triggerLabel: "Cause of Action Date",
    triggerHint: "Date defect, deficiency, or refusal of refund/service occurred",
  },
  {
    id: "appeal_limitation",
    title: "Court Appeal Limitation",
    statute: "Limitation Act 1963",
    triggerLabel: "Impugned Order / Decree Date",
    triggerHint: "Date of judgment or order sought to be challenged",
  },
];

interface MilestoneItem {
  label: string;
  due_date: string;
  days_remaining: number;
  status: "OVERDUE" | "URGENT" | "ACTIVE" | "UPCOMING" | string;
  note: string;
}

interface ParsedLimitationResult {
  track: string;
  title: string;
  statutory_anchor: string;
  trigger_date: string;
  today: string;
  milestones: MilestoneItem[];
  critical_traps: string[];
  ics_content: string;
  ics_filename: string;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeLimitationResponse(
  res: LimitationResponse,
  fallbackTrack: LimitationTrackMeta
): ParsedLimitationResult {
  const rec = res as Record<string, unknown>;
  const rawMilestones = Array.isArray(rec.milestones) ? rec.milestones : [];
  const milestones: MilestoneItem[] = rawMilestones
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
    .map((m) => ({
      label: String(m.label || "Statutory Milestone"),
      due_date: String(m.due_date || ""),
      days_remaining: Number(m.days_remaining ?? 0),
      status: String(m.status || "UPCOMING").toUpperCase(),
      note: String(m.note || ""),
    }));

  const traps = Array.isArray(rec.critical_traps)
    ? rec.critical_traps.map(String)
    : [];

  return {
    track: String(rec.track || fallbackTrack.id),
    title: String(rec.title || fallbackTrack.title),
    statutory_anchor: String(rec.statutory_anchor || fallbackTrack.statute),
    trigger_date: String(rec.trigger_date || res.incident_date || ""),
    today: String(rec.today || getTodayIso()),
    milestones,
    critical_traps: traps,
    ics_content: String(rec.ics_content || ""),
    ics_filename: String(rec.ics_filename || `nyayaclock_${fallbackTrack.id}.ics`),
  };
}

function getStatusStyles(status: string): {
  card: string;
  badge: string;
  pill: string;
} {
  switch (status.toUpperCase()) {
    case "OVERDUE":
      return {
        card: "border-rose-300/90 bg-rose-50/70",
        badge: "border-rose-400/50 bg-rose-100 text-rose-800",
        pill: "bg-rose-600 text-white",
      };
    case "URGENT":
      return {
        card: "border-amber-300/90 bg-amber-50/75",
        badge: "border-amber-400/50 bg-amber-100 text-amber-900",
        pill: "bg-amber-600 text-white",
      };
    case "ACTIVE":
      return {
        card: "border-emerald-300/90 bg-emerald-50/65",
        badge: "border-emerald-400/50 bg-emerald-100 text-emerald-800",
        pill: "bg-emerald-600 text-white",
      };
    default:
      return {
        card: "border-slate-200/90 bg-slate-50/70",
        badge: "border-slate-300/80 bg-slate-100 text-slate-700",
        pill: "bg-slate-700 text-white",
      };
  }
}

export function NyayaClockPanel() {
  const { language, byokKey, userId } = useApp();

  const [selectedTrack, setSelectedTrack] =
    useState<LimitationTrackId>("ni_act_138");
  const [triggerDate, setTriggerDate] = useState<string>(getTodayIso());
  const [secondaryDate, setSecondaryDate] = useState<string>("");
  const [offenceMaxYears, setOffenceMaxYears] = useState<number>(7);
  const [customTitle, setCustomTitle] = useState<string>("");

  const [isCalculating, setIsCalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParsedLimitationResult | null>(null);

  const activeTrack =
    LIMITATION_TRACKS.find((t) => t.id === selectedTrack) ??
    LIMITATION_TRACKS[0];

  const handleTrackChange = (trackId: LimitationTrackId) => {
    setSelectedTrack(trackId);
    setError(null);
  };

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!triggerDate.trim()) {
      setError("Please select a valid trigger date.");
      return;
    }

    setError(null);
    setIsCalculating(true);
    try {
      const response = await calculateLimitation(
        {
          cause_of_action: selectedTrack,
          incident_date: triggerDate.trim(),
          language,
          track: selectedTrack,
          trigger_date: triggerDate.trim(),
          secondary_date:
            activeTrack.showSecondaryDate && secondaryDate.trim()
              ? secondaryDate.trim()
              : null,
          offence_max_years: activeTrack.showOffenceToggle
            ? offenceMaxYears
            : null,
          title: customTitle.trim() || null,
        },
        { byokKey, userId }
      );
      setResult(normalizeLimitationResponse(response, activeTrack));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to calculate statutory limitation milestones."
      );
    } finally {
      setIsCalculating(false);
    }
  };

  const handleDownloadIcs = () => {
    if (!result?.ics_content) return;
    const blob = new Blob([result.ics_content], {
      type: "text/calendar;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = result.ics_filename || "nyayaclock-deadlines.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Obsidian Header */}
      <div className="obsidian-panel p-6 sm:p-7">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Timer className="h-3.5 w-3.5" />
              NyayaClock — Deterministic Limitation Engine
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
              100% Rule-Based · Zero Hallucination · .ics Alerts
            </span>
          </div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Statutory Deadline &amp; Custody Countdown Calculator
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
            Compute exact Indian statutory filing deadlines, default bail custody clocks, and procedural traps deterministically—and export every milestone directly to your calendar as an <span className="font-mono text-amber-300">.ics</span> alert file.
          </p>
        </div>
      </div>

      {/* 5 Statutory Track Selector Pills */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {LIMITATION_TRACKS.map((track) => {
          const isSelected = track.id === selectedTrack;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => handleTrackChange(track.id)}
              className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 ${
                isSelected
                  ? "border-amber-500/80 bg-[#070B14] text-white shadow-lg ring-2 ring-amber-500/25"
                  : "border-slate-200/90 bg-white/95 text-slate-900 hover:-translate-y-0.5 hover:border-amber-400/60 hover:shadow-md"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      isSelected
                        ? "border border-amber-400/40 bg-amber-500/20 text-amber-300"
                        : "border border-slate-200 bg-slate-100 text-slate-700"
                    }`}
                  >
                    {track.statute}
                  </span>
                  {isSelected && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                </div>
                <h3
                  className={`font-display text-base font-semibold leading-snug ${
                    isSelected ? "text-white" : "text-slate-900"
                  }`}
                >
                  {track.title}
                </h3>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Deterministic Date Inputs */}
        <form
          onSubmit={handleCalculate}
          className="civic-card space-y-4 p-5 sm:p-6 xl:col-span-5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Statutory Clock Parameters
            </h3>
            <p className="text-xs text-slate-500">
              Track:{" "}
              <span className="font-mono font-semibold text-amber-700">
                {activeTrack.statute}
              </span>
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {activeTrack.triggerLabel} <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              required
              value={triggerDate}
              onChange={(e) => setTriggerDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              {activeTrack.triggerHint}
            </p>
          </div>

          {activeTrack.showSecondaryDate && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {activeTrack.secondaryLabel}
              </label>
              <input
                type="date"
                value={secondaryDate}
                onChange={(e) => setSecondaryDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {activeTrack.secondaryHint}
              </p>
            </div>
          )}

          {activeTrack.showOffenceToggle && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Maximum Prescribed Punishment (BNSS § 187(3))
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setOffenceMaxYears(7)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${
                    offenceMaxYears < 10
                      ? "border-amber-500 bg-[#070B14] text-white shadow-sm"
                      : "border-slate-200 bg-[#FAF9F6] text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <p className="font-mono text-xs font-bold text-amber-400">
                    &lt; 10 yrs (60d)
                  </p>
                  <p
                    className={`mt-0.5 text-[11px] ${
                      offenceMaxYears < 10 ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    60-day statutory bail clock
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setOffenceMaxYears(10)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${
                    offenceMaxYears >= 10
                      ? "border-amber-500 bg-[#070B14] text-white shadow-sm"
                      : "border-slate-200 bg-[#FAF9F6] text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <p className="font-mono text-xs font-bold text-amber-400">
                    &ge; 10 yrs (90d)
                  </p>
                  <p
                    className={`mt-0.5 text-[11px] ${
                      offenceMaxYears >= 10 ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    90-day death / life / 10y+
                  </p>
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Calendar Label (Optional)
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="e.g., Cheque #482910 vs Vikramaditya Traders"
              className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isCalculating}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#070B14] px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isCalculating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                Computing Statutory Milestones...
              </>
            ) : (
              <>
                <CalendarClock className="h-4 w-4 text-amber-400" />
                Calculate Limitation Clock
              </>
            )}
          </button>
        </form>

        {/* Right: Traffic-Light Milestone Countdown Cards & Critical Traps */}
        <div className="xl:col-span-7">
          <AnimatePresence mode="wait">
            {result ? (
              <motion.div
                key={result.track + result.trigger_date + result.milestones.length}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="space-y-4"
              >
                {/* Result Header + .ics Download */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
                  <div className="space-y-1">
                    <h3 className="font-display text-lg font-semibold text-slate-900">
                      {result.title}
                    </h3>
                    <p className="font-mono text-xs text-slate-500">
                      {result.statutory_anchor} · Trigger:{" "}
                      <span className="font-semibold text-slate-800">
                        {result.trigger_date}
                      </span>
                    </p>
                  </div>

                  {result.ics_content && (
                    <button
                      type="button"
                      onClick={handleDownloadIcs}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-amber-600/25 transition hover:brightness-110"
                    >
                      <CalendarPlus className="h-4 w-4" />
                      Download .ics Calendar Alerts
                    </button>
                  )}
                </div>

                {/* Traffic-Light Milestone Cards */}
                <div className="space-y-3">
                  {result.milestones.map((m, idx) => {
                    const styles = getStatusStyles(m.status);
                    const daysLabel =
                      m.days_remaining < 0
                        ? `${Math.abs(m.days_remaining)}d overdue`
                        : m.days_remaining === 0
                        ? "Due today"
                        : `${m.days_remaining}d remaining`;

                    return (
                      <div
                        key={idx}
                        className={`rounded-2xl border p-4 shadow-sm transition ${styles.card}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${styles.badge}`}
                              >
                                {m.status}
                              </span>
                              <span className="font-mono text-xs font-bold text-slate-900">
                                Due: {m.due_date}
                              </span>
                            </div>
                            <h4 className="font-display text-base font-semibold text-slate-900">
                              {m.label}
                            </h4>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 font-mono text-xs font-bold shadow-sm ${styles.pill}`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {daysLabel}
                          </span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-700">
                          {m.note}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Critical Procedural Traps */}
                {result.critical_traps.length > 0 && (
                  <div className="rounded-2xl border border-rose-300/80 bg-rose-50/90 p-5">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-900">
                      <ShieldAlert className="h-4 w-4 text-rose-600" />
                      Critical Procedural Traps
                    </div>
                    <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-rose-950">
                      {result.critical_traps.map((trap, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-600" />
                          <span>{trap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="empty-clock"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#070B14] text-amber-400 shadow-lg">
                  <CalendarClock className="h-7 w-7" />
                </div>
                <h3 className="mt-4 font-display text-xl font-semibold text-slate-900">
                  Statutory Milestone Countdown
                </h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                  Select a statutory track and trigger date on the left to compute exact traffic-light deadlines, procedural traps, and a 1-click <span className="font-mono font-semibold text-amber-700">.ics</span> calendar alert bundle.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
