"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  Loader2,
  Newspaper,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  CnrParseResponse,
  CourtNewsItem,
  extractOrderTimeline,
  getCourtNews,
  getTrackedCases,
  OrderTimelineEvent,
  parseCnr,
  TrackedCase,
} from "@/lib/api";

const CASE_STAGES = ["Filing", "Notice", "Evidence", "Arguments", "Judgment"];

const SAMPLE_CNRS = [
  { label: "Delhi Saket (Criminal)", cnr: "DLST010012342024" },
  { label: "Mumbai City Civil", cnr: "MHCC010045672023" },
  { label: "Bengaluru District", cnr: "KABG010089122024" },
];

const FALLBACK_SAMPLE_DOCKETS: TrackedCase[] = [
  {
    id: "sample-1",
    cnr: "DLST010012342024",
    title: "State v. Sample Accused — BNS §318(4) Anticipatory Bail",
    court: "District & Sessions Court, Saket, New Delhi",
    stage: "Arguments",
    next_hearing: "2026-01-18",
    notes: "Public Sample Docket — Reply filed by IO; interim protection extended.",
    is_sample: true,
  },
  {
    id: "sample-2",
    cnr: "MHCC010045672023",
    title: "Apex Suppliers v. Horizon Retail — NI Act §138",
    court: "Metropolitan Magistrate Court, Mumbai",
    stage: "Evidence",
    next_hearing: "2026-01-24",
    notes: "Public Sample Docket — Complainant cross-examination scheduled.",
    is_sample: true,
  },
];

function getStageIndex(stage?: string): number {
  const s = (stage ?? "").toLowerCase();
  if (s.includes("judg") || s.includes("dispos") || s.includes("order")) return 4;
  if (s.includes("arg")) return 3;
  if (s.includes("evid") || s.includes("trial") || s.includes("witness")) return 2;
  if (s.includes("notic") || s.includes("summon") || s.includes("appear")) return 1;
  return 0;
}

function buildIcsCalendar(events: OrderTimelineEvent[]): string {
  const formatIcsDate = (dateStr?: string) => {
    const clean = (dateStr ?? "").replace(/[^0-9]/g, "");
    if (clean.length >= 8) return clean.slice(0, 8);
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}${m}${d}`;
  };

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NyayaMitra AI//Indian Court Timeline//EN",
    "CALSCALE:GREGORIAN",
  ];

  events.forEach((ev, idx) => {
    const dt = formatIcsDate(ev.date);
    const summary = (ev.event || "Court Hearing").replace(/[\r\n]+/g, " ");
    const desc = [ev.order_summary, ev.next_action]
      .filter(Boolean)
      .join(" | ")
      .replace(/[\r\n]+/g, " ");
    lines.push(
      "BEGIN:VEVENT",
      `UID:nyayamitra-${Date.now()}-${idx}@nyayamitra.ai`,
      `DTSTART;VALUE=DATE:${dt}`,
      `DTEND;VALUE=DATE:${dt}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc || "Extracted by NyayaMitra AI Court Order Importer"}`,
      "END:VEVENT"
    );
  });

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export default function CaseTrackerPage() {
  const { t, language, model, byokKey, userId } = useApp();

  // CNR state
  const [cnrInput, setCnrInput] = useState("DLST010012342024");
  const [cnrLoading, setCnrLoading] = useState(false);
  const [cnrResult, setCnrResult] = useState<CnrParseResponse | null>(null);
  const [cnrError, setCnrError] = useState("");

  // Tracked cases state
  const [trackedCases, setTrackedCases] = useState<TrackedCase[]>(
    FALLBACK_SAMPLE_DOCKETS
  );
  const [casesLoading, setCasesLoading] = useState(true);

  // Order timeline importer state
  const [orderFile, setOrderFile] = useState<File | null>(null);
  const [orderText, setOrderText] = useState("");
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineEvents, setTimelineEvents] = useState<OrderTimelineEvent[]>([]);
  const [timelineSummary, setTimelineSummary] = useState("");
  const [timelineError, setTimelineError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Court news state
  const [news, setNews] = useState<CourtNewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsTopic, setNewsTopic] = useState("Supreme Court India");

  const loadTracked = async () => {
    setCasesLoading(true);
    try {
      const list = await getTrackedCases({ byokKey, userId });
      if (list.length > 0) {
        setTrackedCases(list);
      } else {
        setTrackedCases(FALLBACK_SAMPLE_DOCKETS);
      }
    } catch {
      setTrackedCases(FALLBACK_SAMPLE_DOCKETS);
    } finally {
      setCasesLoading(false);
    }
  };

  const loadNews = async (topic?: string) => {
    setNewsLoading(true);
    try {
      const items = await getCourtNews(
        { topic: topic ?? newsTopic, limit: 6 },
        { byokKey, userId }
      );
      setNews(items);
    } catch {
      setNews([]);
    } finally {
      setNewsLoading(false);
    }
  };

  useEffect(() => {
    void loadTracked();
    void loadNews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const handleDecodeCnr = async (overrideCnr?: string) => {
    const cleaned = (overrideCnr ?? cnrInput)
      .replace(/[^A-Za-z0-9]/g, "")
      .toUpperCase();
    setCnrInput(cleaned);
    setCnrError("");

    if (cleaned.length !== 16) {
      setCnrError(
        "A valid Indian eCourts CNR must be exactly 16 alphanumeric characters (e.g., DLST010012342024)."
      );
      setCnrResult(null);
      return;
    }

    setCnrLoading(true);
    try {
      const res = await parseCnr(cleaned, { byokKey, userId });
      setCnrResult(res);
    } catch (err) {
      // Provide deterministic client-side structural fallback if backend is offline
      setCnrResult({
        cnr: cleaned,
        valid: /^[A-Z]{4}\d{12}$/.test(cleaned),
        state_code: cleaned.slice(0, 2),
        district_code: cleaned.slice(2, 4),
        establishment_code: cleaned.slice(4, 6),
        case_number: cleaned.slice(6, 12),
        year: cleaned.slice(12, 16),
        ecourts_url: "https://services.ecourts.gov.in/ecourtindia_v6/",
      });
      setCnrError(
        err instanceof Error
          ? `Decoded locally (backend note: ${err.message})`
          : ""
      );
    } finally {
      setCnrLoading(false);
    }
  };

  // Live instant structural decode preview for the hero tiles
  const liveCnrClean = cnrInput.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const decodedTiles = [
    {
      label: "State",
      code: "01–02",
      value:
        cnrResult?.cnr === liveCnrClean
          ? cnrResult.state_name || cnrResult.state_code || "—"
          : liveCnrClean.slice(0, 2) || "—",
      accent: "text-amber-300 border-amber-500/30",
    },
    {
      label: "District",
      code: "03–04",
      value:
        cnrResult?.cnr === liveCnrClean
          ? cnrResult.district_code || "—"
          : liveCnrClean.slice(2, 4) || "—",
      accent: "text-emerald-300 border-emerald-500/30",
    },
    {
      label: "Establishment",
      code: "05–06",
      value:
        cnrResult?.cnr === liveCnrClean
          ? cnrResult.establishment_code || "—"
          : liveCnrClean.slice(4, 6) || "—",
      accent: "text-sky-300 border-sky-500/30",
    },
    {
      label: "Serial No.",
      code: "07–12",
      value:
        cnrResult?.cnr === liveCnrClean
          ? cnrResult.case_number || "—"
          : liveCnrClean.slice(6, 12) || "—",
      accent: "text-slate-100 border-slate-700",
    },
    {
      label: "Filing Year",
      code: "13–16",
      value:
        cnrResult?.cnr === liveCnrClean
          ? cnrResult.year || "—"
          : liveCnrClean.slice(12, 16) || "—",
      accent: "text-amber-200 border-amber-500/25",
    },
  ];

  const handleExtractTimeline = async () => {
    if (!orderFile && !orderText.trim()) {
      setTimelineError("Upload a court order PDF or paste order text first.");
      return;
    }
    setTimelineError("");
    setTimelineLoading(true);
    try {
      const res = await extractOrderTimeline(
        {
          file: orderFile ?? undefined,
          text: orderText.trim() || undefined,
          language,
          model,
        },
        { byokKey, userId }
      );
      setTimelineEvents(res.events ?? []);
      setTimelineSummary(res.summary ?? "");
    } catch (err) {
      setTimelineError(
        err instanceof Error
          ? err.message
          : "Failed to extract court order timeline."
      );
    } finally {
      setTimelineLoading(false);
    }
  };

  const handleDownloadIcs = () => {
    if (timelineEvents.length === 0) return;
    const ics = buildIcsCalendar(timelineEvents);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nyayamitra-court-hearings.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Obsidian CNR Decoder Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#070B14] text-white shadow-xl">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-500/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/4 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                  <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.pages.tracker.badge}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                  16-Digit eCourts CNR + .ics Calendar
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {t.pages.tracker.title}
              </h1>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                {t.pages.tracker.subtitle}
              </p>
            </div>

            <a
              href={
                cnrResult?.ecourts_url ||
                "https://services.ecourts.gov.in/ecourtindia_v6/"
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-emerald-950/50 ring-1 ring-emerald-400/40 transition hover:bg-emerald-500"
            >
              Open Official eCourts
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          {/* Large 16-Digit Monospace CNR Input */}
          <div className="rounded-xl border border-slate-800 bg-[#0B1120]/90 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-widest text-slate-300">
                <Search
                  className="h-3.5 w-3.5 text-amber-400"
                  aria-hidden="true"
                />
                16-Digit Case Number Record (CNR) Decoder
              </span>
              <span
                className={`font-mono text-[11px] font-bold ${
                  liveCnrClean.length === 16
                    ? "text-emerald-400"
                    : "text-slate-400"
                }`}
              >
                {liveCnrClean.length}/16 CHARS
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleDecodeCnr();
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                maxLength={16}
                value={cnrInput}
                onChange={(e) => setCnrInput(e.target.value.toUpperCase())}
                placeholder="DLST010012342024"
                className="flex-1 rounded-xl border border-slate-700 bg-[#070B14] px-4 py-3 font-mono text-base font-bold tracking-[0.22em] text-amber-300 placeholder:text-slate-600 focus:border-amber-400 focus:outline-none sm:text-lg"
              />
              <button
                type="submit"
                disabled={cnrLoading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D97706] via-amber-500 to-[#B45309] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white shadow-md transition hover:brightness-110 disabled:opacity-60"
              >
                {cnrLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                )}
                Verify &amp; Decode
              </button>
            </form>

            {/* Sample CNR Quick Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Sample CNRs:
              </span>
              {SAMPLE_CNRS.map((s) => (
                <button
                  key={s.cnr}
                  type="button"
                  onClick={() => void handleDecodeCnr(s.cnr)}
                  className="rounded-full border border-slate-700 bg-slate-900/80 px-3 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-amber-400/60 hover:text-amber-300"
                >
                  {s.label}
                </button>
              ))}
              {cnrResult && (
                <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {cnrResult.valid
                    ? "Valid 16-Digit CNR Structure"
                    : "Invalid Format"}
                </span>
              )}
            </div>

            {cnrError && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                  aria-hidden="true"
                />
                <span>{cnrError}</span>
              </div>
            )}

            {/* Instant Decoded Tiles */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {decodedTiles.map((tile) => (
                <div
                  key={tile.label}
                  className={`min-w-0 rounded-xl border bg-[#070B14]/90 p-3 text-center ${tile.accent}`}
                >
                  <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-slate-500">
                    <span>{tile.label}</span>
                    <span>{tile.code}</span>
                  </div>
                  <div className="mt-1.5 truncate font-mono text-sm font-bold">
                    {tile.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Tracked Cases & Public Sample Dockets with Glowing 5-Stage Progress Stepper */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              Tracked Cases &amp; Public Sample Dockets
            </h2>
            <p className="text-xs text-slate-500">
              Visual 5-stage Indian judicial lifecycle: Filing → Notice → Evidence
              → Arguments → Judgment
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTracked()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${casesLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {trackedCases.map((item, idx) => {
            const activeIdx = getStageIndex(item.stage);
            const isSample = Boolean(
              item.is_sample || String(item.notes ?? "").includes("Sample")
            );
            const progressPct = (activeIdx / (CASE_STAGES.length - 1)) * 100;

            return (
              <div
                key={item.id ?? `${item.cnr}-${idx}`}
                className="min-w-0 rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50/70 to-white p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[#070B14] px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-wider text-amber-300">
                        {item.cnr}
                      </span>
                      {isSample ? (
                        <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                          Public Sample Docket
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                          Tracked Case
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-[#0F172A]">
                      {item.title || `Case ${item.cnr}`}
                    </h3>
                    {item.court && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.court}
                      </p>
                    )}
                  </div>
                  {item.next_hearing && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-right">
                      <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-amber-800">
                        Next Hearing
                      </div>
                      <div className="font-mono text-xs font-extrabold text-[#0F172A]">
                        {item.next_hearing}
                      </div>
                    </div>
                  )}
                </div>

                {/* Glowing 5-Stage Judicial Progress Stepper */}
                <div className="rounded-xl border border-slate-200/80 bg-[#070B14] px-4 py-4">
                  <div className="relative">
                    {/* Track line */}
                    <div className="absolute left-[10%] right-[10%] top-3.5 h-1 rounded-full bg-slate-800" />
                    {/* Active luminous line */}
                    <div
                      className="absolute left-[10%] top-3.5 h-1 rounded-full bg-gradient-to-r from-emerald-400 via-emerald-400 to-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.65)] transition-all duration-500"
                      style={{ width: `${progressPct * 0.8}%` }}
                    />

                    <div className="relative grid grid-cols-5 gap-1">
                      {CASE_STAGES.map((stageName, sIdx) => {
                        const done = sIdx < activeIdx;
                        const current = sIdx === activeIdx;
                        return (
                          <div
                            key={stageName}
                            className="flex flex-col items-center"
                          >
                            <div
                              className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-bold transition ${
                                current
                                  ? "bg-amber-400 text-[#070B14] shadow-[0_0_16px_4px_rgba(251,191,36,0.6)] ring-4 ring-amber-400/20"
                                  : done
                                  ? "bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.5)]"
                                  : "border border-slate-700 bg-slate-900 text-slate-500"
                              }`}
                            >
                              {done ? "✓" : sIdx + 1}
                            </div>
                            <span
                              className={`mt-2 text-center font-mono text-[10px] font-semibold ${
                                current
                                  ? "text-amber-300"
                                  : done
                                  ? "text-emerald-300"
                                  : "text-slate-500"
                              }`}
                            >
                              {stageName}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {item.notes && (
                  <p className="text-xs leading-relaxed text-slate-600">
                    {item.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Court Order PDF Timeline Importer + One-Click .ics Download */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">
                Court Order PDF Timeline Importer
              </h2>
              <p className="text-[11px] text-slate-500">
                Extract hearing dates, filing deadlines &amp; export directly to
                Google/Apple Calendar
              </p>
            </div>
          </div>
          {timelineEvents.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download .ics Calendar
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-3 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,image/*"
                className="hidden"
                onChange={(e) => setOrderFile(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-[#0F172A] transition hover:border-[#0F172A]"
              >
                <FileUp
                  className="h-3.5 w-3.5 text-[#D97706]"
                  aria-hidden="true"
                />
                {orderFile ? orderFile.name : "Upload Order PDF / Image"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setOrderText(
                    "ORDER DATED 10.12.2025: Heard learned counsel for the applicant. Notice issued to State returnable on 18.01.2026. IO directed to file status report by 12.01.2026. Interim protection granted till next date of hearing."
                  )
                }
                className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
              >
                Load Sample Order
              </button>
            </div>

            <textarea
              rows={4}
              value={orderText}
              onChange={(e) => setOrderText(e.target.value)}
              placeholder="Or paste daily court order / zimni order text to extract hearing dates & deadlines..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-800 focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />

            {timelineError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {timelineError}
              </div>
            )}

            <button
              type="button"
              disabled={timelineLoading}
              onClick={() => void handleExtractTimeline()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#070B14] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-900 disabled:opacity-60"
            >
              {timelineLoading ? (
                <Loader2
                  className="h-4 w-4 animate-spin text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <Calendar
                  className="h-4 w-4 text-amber-400"
                  aria-hidden="true"
                />
              )}
              Extract Hearing Timeline
            </button>
          </div>

          <div className="min-w-0 lg:col-span-6">
            {timelineEvents.length === 0 ? (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
                <Calendar className="h-7 w-7 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-600">
                  Extracted Hearing Milestones Appear Here
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Upload a daily zimni order or load the sample order to
                  generate a one-click `.ics` calendar file.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {timelineSummary && (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                    {timelineSummary}
                  </p>
                )}
                <div className="space-y-2.5">
                  {timelineEvents.map((ev, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-sm"
                    >
                      <span className="shrink-0 rounded-lg bg-[#070B14] px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300">
                        {ev.date || "TBD"}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-[#0F172A]">{ev.event}</p>
                        {ev.order_summary && (
                          <p className="mt-0.5 leading-relaxed text-slate-600">
                            {ev.order_summary}
                          </p>
                        )}
                        {ev.next_action && (
                          <p className="mt-1.5 font-semibold text-emerald-700">
                            Next Action: {ev.next_action}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Magazine-Style Live Court News & Supreme Court Updates */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
              <Newspaper
                className="h-4 w-4 text-[#D97706]"
                aria-hidden="true"
              />
              Live Court Dispatch &amp; Supreme Court Updates
            </h2>
            <p className="text-xs text-slate-500">
              Verified Indian legal reporting across Supreme Court &amp; High
              Courts
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {["Supreme Court India", "BNS BNSS 2024", "High Court Bail"].map(
              (topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setNewsTopic(topic);
                    void loadNews(topic);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    newsTopic === topic
                      ? "bg-[#070B14] text-amber-300 shadow-sm"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {topic}
                </button>
              )
            )}
          </div>
        </div>

        {newsLoading ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#D97706]" />
            Fetching verified Indian court updates…
          </div>
        ) : news.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            No live court news items available right now. Check backend
            `/api/tracker/news` connectivity or switch topic above.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {news.map((item, idx) => (
              <article
                key={`${item.title}-${idx}`}
                className="group flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-b from-white to-slate-50/70 p-5 transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800 ring-1 ring-amber-200">
                      {item.source || item.court || "Indian Courts"}
                    </span>
                    {item.published_at && (
                      <span className="font-mono text-[10px] text-slate-400">
                        {item.published_at}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 text-sm font-extrabold leading-snug tracking-tight text-[#0F172A] group-hover:text-[#B45309]">
                    {item.title}
                  </h3>
                  {item.summary && (
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
                      {item.summary}
                    </p>
                  )}
                </div>
                {item.url && (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669] hover:text-emerald-800"
                    >
                      Read Full Dispatch
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
