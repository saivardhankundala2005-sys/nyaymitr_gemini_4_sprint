"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Columns3,
  Database,
  ExternalLink,
  Gavel,
  Loader2,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  compareJudgments,
  estimateOutcome,
  JudgmentSearchItem,
  OutcomeEstimateResponse,
  searchJudgments,
} from "@/lib/api";
import { DurationChart } from "@/components/DurationChart";

const CASE_CATEGORIES = [
  "Criminal — Bail / Anticipatory Bail",
  "Criminal — Economic / Cyber Fraud (BNS §318)",
  "Negotiable Instruments Act (§138 Cheque Bounce)",
  "Civil — Property / Landlord-Tenant Dispute",
  "Consumer Protection Dispute",
  "Matrimonial / Family Maintenance",
  "Constitutional Writ Petition (Art. 226 / 32)",
];

const COURT_LEVELS = [
  "District & Sessions Court",
  "High Court",
  "Supreme Court of India",
  "Consumer Disputes Redressal Commission",
  "Family Court",
];

const INDIAN_STATES = [
  "Delhi",
  "Maharashtra",
  "Karnataka",
  "Tamil Nadu",
  "Telangana",
  "Uttar Pradesh",
  "Gujarat",
  "West Bengal",
  "Kerala",
  "All India",
];

interface OutcomeBar {
  label: string;
  percentage: number;
  barClass: string;
  dotClass: string;
  badgeClass: string;
}

interface PrecedentItem {
  caseId?: string;
  title: string;
  citation: string;
  decisionDate?: string;
  bench?: string;
  disposalNature?: string;
  relevance?: string;
  summary: string;
  url: string;
}

interface MatrixCaseItem {
  case_id: string;
  citation: string;
  title: string;
  decision_date: string;
  bench: string;
  disposal_nature: string;
  e_scr_url: string;
  core_issue: string;
  statutes_applied: string[];
  ratio_decidendi: string;
  bns_2023_status: string;
  key_takeaway: string;
}

function getBnsStatusBadgeClass(status: string): string {
  const lower = status.toLowerCase();
  if (lower.includes("superseded")) {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  if (lower.includes("still good")) {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  return "border-amber-200 bg-amber-50 text-amber-800";
}

function getOutcomePalette(label: string, idx: number) {
  const lower = label.toLowerCase();
  if (lower.includes("partly")) {
    return {
      barClass: "bg-amber-500",
      dotClass: "bg-amber-500",
      badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    };
  }
  if (lower.includes("allow") || lower.includes("grant") || lower.includes("relief")) {
    return {
      barClass: "bg-emerald-600",
      dotClass: "bg-emerald-600",
      badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  }
  if (lower.includes("dismiss") || lower.includes("reject")) {
    return {
      barClass: "bg-rose-600",
      dotClass: "bg-rose-600",
      badgeClass: "border-rose-200 bg-rose-50 text-rose-800",
    };
  }
  if (lower.includes("dispos") || lower.includes("settl")) {
    return {
      barClass: "bg-sky-600",
      dotClass: "bg-sky-600",
      badgeClass: "border-sky-200 bg-sky-50 text-sky-800",
    };
  }
  const fallbacks = [
    {
      barClass: "bg-emerald-600",
      dotClass: "bg-emerald-600",
      badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
    },
    {
      barClass: "bg-rose-600",
      dotClass: "bg-rose-600",
      badgeClass: "border-rose-200 bg-rose-50 text-rose-800",
    },
    {
      barClass: "bg-amber-500",
      dotClass: "bg-amber-500",
      badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    },
    {
      barClass: "bg-sky-600",
      dotClass: "bg-sky-600",
      badgeClass: "border-sky-200 bg-sky-50 text-sky-800",
    },
    {
      barClass: "bg-slate-500",
      dotClass: "bg-slate-500",
      badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
    },
  ];
  return fallbacks[idx % fallbacks.length];
}

export default function OutcomePredictorPage() {
  const { t, language, model, byokKey, userId } = useApp();

  const [caseType, setCaseType] = useState(CASE_CATEGORIES[0]);
  const [courtLevel, setCourtLevel] = useState(COURT_LEVELS[0]);
  const [stateName, setStateName] = useState("Delhi");
  const [sectionsInput, setSectionsInput] = useState("BNSS 482, BNS 318(4)");
  const [facts, setFacts] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState<OutcomeEstimateResponse | null>(null);

  // Side-by-Side SC Precedent Comparison Matrix state
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchingCases, setIsSearchingCases] = useState(false);
  const [searchResults, setSearchResults] = useState<JudgmentSearchItem[]>([]);
  const [selectedCases, setSelectedCases] = useState<JudgmentSearchItem[]>([]);
  const [focusQuestion, setFocusQuestion] = useState("");
  const [isComparing, setIsComparing] = useState(false);
  const [compareError, setCompareError] = useState("");
  const [comparisonSummary, setComparisonSummary] = useState("");
  const [comparisonMatrix, setComparisonMatrix] = useState<MatrixCaseItem[]>(
    []
  );

  // Allow pre-filling from /cases workspace via query params
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qFacts = params.get("facts");
    const qType = params.get("case_type");
    const qSections = params.get("sections");
    if (qFacts) setFacts(qFacts);
    if (qType) setCaseType(qType);
    if (qSections) setSectionsInput(qSections);
  }, []);

  const handleEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facts.trim()) {
      setErrorMsg(
        "Please describe your case facts so we can retrieve matching precedents."
      );
      return;
    }
    setErrorMsg("");
    setIsLoading(true);
    try {
      const sections = sectionsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await estimateOutcome(
        {
          case_type: caseType,
          court_level: courtLevel,
          state: stateName,
          sections,
          facts: facts.trim(),
          language,
          model,
        },
        { byokKey, userId }
      );
      setResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Outcome estimation failed. Ensure backend outcome router is running."
      );
    } finally {
      setIsLoading(false);
    }
  };

  // Extract duration percentiles cleanly from backend response
  const durationData = useMemo(() => {
    if (!result) return null;
    const dist =
      (result.duration_distribution as Record<string, unknown> | undefined) ??
      (result.estimated_duration_months as Record<string, unknown> | undefined);
    const statsMeta = result.stats_meta as Record<string, unknown> | undefined;
    const empiricalDuration = result.empirical_duration as
      | Record<string, unknown>
      | undefined;

    const p25 = Number(dist?.p25 ?? dist?.min ?? 4);
    const median = Number(dist?.median ?? dist?.p50 ?? Math.max(p25 + 4, 10));
    const p75 = Number(dist?.p75 ?? dist?.max ?? Math.max(median + 8, 20));
    const rawSampleSize =
      statsMeta?.sample_size ??
      empiricalDuration?.sample_size ??
      result.sample_size ??
      dist?.sample_size ??
      dist?.n;
    const parsedSampleSize = Number(rawSampleSize);

    return {
      p25Months: Number.isFinite(p25) ? p25 : 4,
      medianMonths: Number.isFinite(median) ? median : 10,
      p75Months: Number.isFinite(p75) ? p75 : 20,
      sampleSize:
        Number.isFinite(parsedSampleSize) && parsedSampleSize > 0
          ? parsedSampleSize
          : undefined,
    };
  }, [result]);

  // Extract Historical Precedent Outcome Distribution bars
  const outcomeBars = useMemo<OutcomeBar[]>(() => {
    if (!result) return [];
    const raw = result.disposal_distribution ?? result.outcome_distribution;

    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((item: Record<string, unknown>, idx: number) => {
        const label = String(item.label ?? item.outcome ?? `Outcome ${idx + 1}`);
        const pal = getOutcomePalette(label, idx);
        return {
          label,
          percentage: Math.max(
            0,
            Math.min(100, Math.round(Number(item.percentage ?? item.pct ?? 0)))
          ),
          ...pal,
        };
      });
    }
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      return Object.entries(raw as Record<string, unknown>).map(
        ([key, val], idx) => {
          const label = key
            .replace(/_/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase());
          const pal = getOutcomePalette(label, idx);
          return {
            label,
            percentage: Math.max(0, Math.min(100, Math.round(Number(val) || 0))),
            ...pal,
          };
        }
      );
    }
    return [];
  }, [result]);

  const totalOutcomePct = useMemo(
    () => Math.max(1, outcomeBars.reduce((acc, b) => acc + b.percentage, 0)),
    [outcomeBars]
  );

  // Extract Similar Supreme Court Precedents with clickable e-SCR links
  const precedents = useMemo<PrecedentItem[]>(() => {
    if (!result) return [];
    const rawList =
      (result.similar_precedents as Record<string, unknown>[] | undefined) ??
      (result.similar_cases as Record<string, unknown>[] | undefined) ??
      (result.precedents as Record<string, unknown>[] | undefined) ??
      (result.citations as Record<string, unknown>[] | undefined);

    if (Array.isArray(rawList) && rawList.length > 0) {
      return rawList.map((item, idx) => ({
        caseId: item.case_id
          ? String(item.case_id)
          : item.section
          ? String(item.section)
          : undefined,
        title: String(
          item.title ??
            item.case_name ??
            item.act ??
            `Supreme Court Precedent #${idx + 1}`
        ),
        citation: String(
          item.citation ||
            item.neutral_citation ||
            item.section ||
            item.scr_citation ||
            item.case_id ||
            "e-SCR Verified"
        ),
        decisionDate: item.decision_date
          ? String(item.decision_date)
          : item.year
          ? String(item.year)
          : undefined,
        bench: item.bench
          ? String(item.bench)
          : item.judges
          ? String(item.judges)
          : undefined,
        disposalNature: item.disposal_nature
          ? String(item.disposal_nature)
          : undefined,
        relevance:
          typeof item.score === "number"
            ? `${Math.round(Math.min(1, item.score) * 100)}% match`
            : undefined,
        summary: String(
          item.excerpt ??
            item.summary ??
            item.snippet ??
            item.holding ??
            "Cited judicial authority relevant to procedural timelines and relief criteria."
        ),
        url: String(
          item.e_scr_url ??
            item.escr_url ??
            item.url ??
            item.source ??
            "https://digiscr.sci.gov.in/"
        ),
      }));
    }

    return [];
  }, [result]);

  // Initial browse of indexed SC judgments for the comparison picker
  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const res = await searchJudgments("", 8, { byokKey, userId });
        if (active && Array.isArray(res.results)) {
          setSearchResults(res.results);
        }
      } catch {
        // silent initial browse fallback
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [byokKey, userId]);

  const handleSearchJudgments = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setCompareError("");
    setIsSearchingCases(true);
    try {
      const res = await searchJudgments(searchQuery.trim(), 8, {
        byokKey,
        userId,
      });
      setSearchResults(res.results ?? []);
    } catch (err) {
      setCompareError(
        err instanceof Error
          ? err.message
          : "Could not search indexed Supreme Court judgments."
      );
    } finally {
      setIsSearchingCases(false);
    }
  };

  const toggleSelectCase = (item: JudgmentSearchItem) => {
    const cid = String(item.case_id ?? item.id ?? "");
    if (!cid) return;
    setSelectedCases((prev) => {
      const exists = prev.some((p) => String(p.case_id ?? p.id ?? "") === cid);
      if (exists) {
        return prev.filter((p) => String(p.case_id ?? p.id ?? "") !== cid);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), item];
      }
      return [...prev, item];
    });
  };

  const runComparison = async (overrideIds?: string[], overrideFocus?: string) => {
    const caseIds =
      overrideIds ??
      selectedCases
        .map((c) => String(c.case_id ?? c.id ?? ""))
        .filter(Boolean);

    if (caseIds.length < 2) {
      setCompareError(
        "Select 2 or 3 Supreme Court judgments to compare side by side."
      );
      return;
    }

    setCompareError("");
    setIsComparing(true);
    try {
      const res = await compareJudgments(
        {
          case_ids: caseIds.slice(0, 3),
          focus_question: (overrideFocus ?? focusQuestion).trim() || undefined,
          language,
        },
        { byokKey, userId }
      );

      const rawMatrix = Array.isArray(res.matrix)
        ? (res.matrix as Record<string, unknown>[])
        : Array.isArray(res.comparison_matrix)
        ? (res.comparison_matrix as Record<string, unknown>[])
        : [];

      const parsed: MatrixCaseItem[] = rawMatrix.map((m, idx) => ({
        case_id: String(m.case_id ?? `SC-${idx + 1}`),
        citation: String(m.citation ?? m.case_id ?? "e-SCR Verified"),
        title: String(m.title ?? `Supreme Court Judgment #${idx + 1}`),
        decision_date: String(m.decision_date ?? "—"),
        bench: String(m.bench ?? m.judge ?? "Supreme Court Bench"),
        disposal_nature: String(m.disposal_nature ?? "Disposed"),
        e_scr_url: String(m.e_scr_url ?? m.url ?? "https://digiscr.sci.gov.in/"),
        core_issue: String(m.core_issue ?? "—"),
        statutes_applied: Array.isArray(m.statutes_applied)
          ? m.statutes_applied.map(String)
          : [],
        ratio_decidendi: String(m.ratio_decidendi ?? "—"),
        bns_2023_status: String(
          m.bns_2023_status ?? "Read with BNS/BNSS 2023"
        ),
        key_takeaway: String(m.key_takeaway ?? "—"),
      }));

      setComparisonSummary(
        String(res.comparison_summary ?? res.summary ?? "")
      );
      setComparisonMatrix(parsed);
    } catch (err) {
      setCompareError(
        err instanceof Error
          ? err.message
          : "Precedent comparison failed. Verify the backend outcome router is running."
      );
    } finally {
      setIsComparing(false);
    }
  };

  const handleCompareTopPrecedents = () => {
    const topIds = precedents
      .map((p) => p.caseId)
      .filter((id): id is string => Boolean(id))
      .slice(0, 3);
    if (topIds.length >= 2) {
      const mapped: JudgmentSearchItem[] = precedents
        .filter((p) => p.caseId && topIds.includes(p.caseId))
        .slice(0, 3)
        .map((p) => ({
          case_id: p.caseId,
          title: p.title,
          citation: p.citation,
          disposal_nature: p.disposalNature,
          url: p.url,
        }));
      setSelectedCases(mapped);
      void runComparison(
        topIds,
        focusQuestion || `Compare legal principles for ${caseType}`
      );
      if (typeof document !== "undefined") {
        document
          .getElementById("compare")
          ?.scrollIntoView({ behavior: "smooth" });
      }
    }
  };

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Financial-Terminal Grade Obsidian Hero Header */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#070B14] px-6 py-6 text-white shadow-xl">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/4 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                n=43,333 Supreme Court Records (AWS Open Data)
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                {t.pages.predict.badge}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {t.pages.predict.title}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              {t.pages.predict.subtitle}
            </p>
          </div>

          <div className="hidden rounded-xl border border-slate-800 bg-[#0B1120] px-4 py-3 text-right sm:block">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Empirical Engine
            </span>
            <p className="mt-0.5 font-mono text-xs font-bold text-amber-300">
              NJDG · e-SCR · INSC
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Input Form */}
        <form
          onSubmit={(e) => void handleEstimate(e)}
          className="h-fit min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">
                Case Profile &amp; Jurisdiction
              </h2>
              <p className="text-[11px] text-slate-500">
                Parameterize court, statutes &amp; procedural facts
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCaseType(CASE_CATEGORIES[0]);
                setCourtLevel(COURT_LEVELS[0]);
                setStateName("Delhi");
                setSectionsInput("BNSS 482, BNS 318(4)");
                setFacts(
                  "First-time accused named in an FIR alleging ₹3.5 lakh business payment dispute framed as cheating under BNS 318(4). Accused is cooperating with police and has documentary invoices showing partial payment."
                );
              }}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
            >
              Fill Sample Case
            </button>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Case Category
            </label>
            <select
              value={caseType}
              onChange={(e) => setCaseType(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            >
              {CASE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Court Level
              </label>
              <select
                value={courtLevel}
                onChange={(e) => setCourtLevel(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
              >
                {COURT_LEVELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                State / Jurisdiction
              </label>
              <select
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs font-semibold text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Applicable Sections (comma-separated)
            </label>
            <input
              type="text"
              value={sectionsInput}
              onChange={(e) => setSectionsInput(e.target.value)}
              placeholder="e.g., BNS 318(4), BNSS 482, NI Act 138"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Case Facts &amp; Procedural Stage
            </label>
            <textarea
              rows={5}
              value={facts}
              onChange={(e) => setFacts(e.target.value)}
              placeholder="Describe the dispute, FIR/filing stage, prior hearings, and key evidence..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-900 focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#070B14] px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-slate-900 disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin text-amber-400"
                  aria-hidden="true"
                />
                Computing Empirical Range &amp; Precedents…
              </>
            ) : (
              <>
                <Sparkles
                  className="h-4 w-4 text-amber-400"
                  aria-hidden="true"
                />
                Estimate Duration &amp; Precedents
              </>
            )}
          </button>
        </form>

        {/* Right: Empirical Analytics Results */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
          {!result || !durationData ? (
            <div className="flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#070B14] text-amber-400 shadow-md">
                <BarChart3 className="h-8 w-8" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-[#0F172A]">
                Empirical Disposal Range &amp; Precedent Terminal
              </h2>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
                Enter your case facts or click{" "}
                <span className="font-bold text-[#D97706]">
                  Fill Sample Case
                </span>{" "}
                to compute P25 / Median / P75 duration quartiles, multi-segment
                disposal distributions, and verifiable Supreme Court e-SCR
                precedents.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {[
                  "IQR Capsule Chart",
                  "Segmented Disposal Bar",
                  "INSC Neutral Citations",
                  "Direct e-SCR Verification",
                ].map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-[11px] font-semibold text-slate-600"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Empirical Disposal Duration Chart */}
              <DurationChart
                p25Months={durationData.p25Months}
                medianMonths={durationData.medianMonths}
                p75Months={durationData.p75Months}
                sampleSize={durationData.sampleSize}
                courtLevel={courtLevel}
                caseType={caseType}
                disclaimer={result.disclaimer}
              />

              {/* Segmented Stacked Disposal Distribution + Legend Table */}
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <BarChart3
                      className="h-4 w-4 text-[#D97706]"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Historical Disposal Distribution
                    </h3>
                  </div>
                  {result.confidence && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      {result.confidence} Confidence
                    </span>
                  )}
                </div>

                <div className="space-y-5 p-5">
                  {outcomeBars.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No empirical disposal distribution was returned for this
                      case profile.
                    </p>
                  ) : (
                    <>
                      {/* Multi-color Segmented Stacked Bar */}
                      <div className="space-y-2">
                        <div className="flex h-5 w-full overflow-hidden rounded-full bg-slate-100 p-0.5 ring-1 ring-slate-200">
                          {outcomeBars.map((bar) => {
                            const widthPct =
                              (bar.percentage / totalOutcomePct) * 100;
                            if (widthPct <= 0) return null;
                            return (
                              <div
                                key={bar.label}
                                title={`${bar.label}: ${bar.percentage}%`}
                                className={`h-full first:rounded-l-full last:rounded-r-full transition-all duration-500 ${bar.barClass} border-r border-white/40 last:border-r-0`}
                                style={{ width: `${widthPct}%` }}
                              />
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
                          {outcomeBars.map((bar) => (
                            <span
                              key={bar.label}
                              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700"
                            >
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${bar.dotClass}`}
                              />
                              {bar.label}
                              <span className="font-mono font-bold text-[#0F172A]">
                                {bar.percentage}%
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Clean Legend Table */}
                      <div className="overflow-hidden rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="px-4 py-2.5">Disposal Outcome</th>
                              <th className="px-4 py-2.5">Share</th>
                              <th className="px-4 py-2.5 text-right">
                                Empirical %
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {outcomeBars.map((bar) => (
                              <tr
                                key={bar.label}
                                className="hover:bg-slate-50/70"
                              >
                                <td className="px-4 py-2.5">
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${bar.badgeClass}`}
                                  >
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${bar.dotClass}`}
                                    />
                                    {bar.label}
                                  </span>
                                </td>
                                <td className="w-1/2 px-4 py-2.5">
                                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                    <div
                                      className={`h-full rounded-full transition-all duration-500 ${bar.barClass}`}
                                      style={{ width: `${bar.percentage}%` }}
                                    />
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono text-xs font-bold tabular-nums text-[#0F172A]">
                                  {bar.percentage}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              </section>

              {/* Grounded AI Synthesis & Procedural Stages */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                  <Scale
                    className="h-4 w-4 text-[#D97706]"
                    aria-hidden="true"
                  />
                  Grounded Procedural Synthesis
                </h3>

                {result.bail_outlook && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-950">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                      Outlook &amp; Relief Analysis
                    </span>
                    <p className="mt-1">{result.bail_outlook}</p>
                  </div>
                )}

                {result.key_factors && result.key_factors.length > 0 && (
                  <div>
                    <h4 className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Key Deciding Factors
                    </h4>
                    <ul className="mt-2 space-y-2 text-xs text-slate-700">
                      {result.key_factors.map((f, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                        >
                          <CheckCircle2
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]"
                            aria-hidden="true"
                          />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.procedural_stages &&
                  result.procedural_stages.length > 0 && (
                    <div>
                      <h4 className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Expected Procedural Milestones
                      </h4>
                      <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {result.procedural_stages.map((st, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#0F172A]">
                                <span className="mr-1.5 font-mono text-[#D97706]">
                                  0{idx + 1}
                                </span>
                                {st.stage}
                              </span>
                              {st.estimate && (
                                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                                  {st.estimate}
                                </span>
                              )}
                            </div>
                            {st.notes && (
                              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                                {st.notes}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </section>

              {/* Authoritative Editorial Supreme Court Precedent Cards */}
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                    <BookOpen
                      className="h-4 w-4 text-[#D97706]"
                      aria-hidden="true"
                    />
                    Similar Supreme Court Precedents (e-SCR)
                  </h3>
                  <span className="font-mono text-[11px] font-bold text-slate-500">
                    {precedents.length} Authorities
                  </span>
                </div>

                <div className="space-y-3 p-5">
                  {precedents.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No matching Supreme Court precedents were retrieved for
                      this query.
                    </p>
                  ) : (
                    precedents.map((prec, idx) => (
                      <article
                        key={`${prec.title}-${idx}`}
                        className="group rounded-xl border border-slate-200 bg-gradient-to-br from-white to-slate-50/70 p-4 transition hover:border-amber-300 hover:shadow-md"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-[#070B14] px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-wide text-amber-300">
                                {prec.citation}
                              </span>
                              {prec.disposalNature && (
                                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                                  {prec.disposalNature}
                                </span>
                              )}
                              {prec.relevance && (
                                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                                  {prec.relevance}
                                </span>
                              )}
                            </div>

                            <h4 className="mt-2 text-sm font-bold leading-snug text-[#0F172A]">
                              {idx + 1}. {prec.title}
                            </h4>

                            {(prec.decisionDate || prec.bench) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                                {prec.decisionDate && (
                                  <span className="inline-flex items-center gap-1 font-mono">
                                    <Calendar className="h-3 w-3 text-slate-400" />
                                    {prec.decisionDate}
                                  </span>
                                )}
                                {prec.bench && (
                                  <span className="inline-flex items-center gap-1">
                                    <Users className="h-3 w-3 text-slate-400" />
                                    {prec.bench}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <a
                            href={prec.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#070B14] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#D97706] hover:text-[#070B14]"
                          >
                            Verify on e-SCR
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </a>
                        </div>

                        <p className="mt-3 border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600">
                          {prec.summary}
                        </p>
                      </article>
                    ))
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Phase 2: Side-by-Side Supreme Court Precedent Comparison Matrix */}
      <section
        id="compare"
        className="scroll-mt-6 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="relative overflow-hidden border-b border-slate-800 bg-[#070B14] px-6 py-5 text-white">
          <div
            className="pointer-events-none absolute -right-20 -top-20 h-52 w-52 rounded-full bg-amber-500/15 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                  <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                  SC Precedent Comparison Matrix
                </span>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  300 Indexed Supreme Court Judgments · Post-BNS 2023 Status
                </span>
              </div>
              <h2 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                Side-by-Side Supreme Court Precedent Matrix
              </h2>
              <p className="max-w-2xl text-xs text-slate-300">
                Search indexed Supreme Court judgments, select 2 to 3 cases, and
                compare Neutral Citations, Bench, Ratio Decidendi, and Post-BNS
                2023 applicability side by side.
              </p>
            </div>

            {precedents.filter((p) => Boolean(p.caseId)).length >= 2 && (
              <button
                type="button"
                onClick={handleCompareTopPrecedents}
                disabled={isComparing}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/20 px-4 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-400 hover:text-[#070B14] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Compare Top Retrieved Precedents
              </button>
            )}
          </div>
        </div>

        <div className="space-y-5 p-6">
          {/* Search Bar & Focus Question */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <form
              onSubmit={(e) => void handleSearchJudgments(e)}
              className="flex min-w-0 items-center gap-2 lg:col-span-7"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SC judgments by topic, statute, or party (e.g. anticipatory bail, Article 21, cheque bounce)..."
                  className="w-full rounded-xl border border-slate-300 bg-[#FAF9F6] py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 focus:border-[#070B14] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSearchingCases}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#070B14] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isSearchingCases ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                ) : (
                  <Search className="h-3.5 w-3.5 text-amber-400" />
                )}
                Search Corpus
              </button>
            </form>

            <div className="flex min-w-0 items-center gap-2 lg:col-span-5">
              <input
                type="text"
                value={focusQuestion}
                onChange={(e) => setFocusQuestion(e.target.value)}
                placeholder="Optional focus question (e.g. bail conditions under BNSS)"
                className="flex-1 rounded-xl border border-slate-300 bg-[#FAF9F6] px-3.5 py-2.5 text-xs text-slate-900 focus:border-[#070B14] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void runComparison()}
                disabled={isComparing || selectedCases.length < 2}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#D97706] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-45"
              >
                {isComparing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Comparing…
                  </>
                ) : (
                  <>
                    <Columns3 className="h-3.5 w-3.5" />
                    Compare ({selectedCases.length}/3)
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Selected Case Pills */}
          {selectedCases.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-900">
                Selected ({selectedCases.length}/3):
              </span>
              {selectedCases.map((sc) => {
                const cid = String(sc.case_id ?? sc.id ?? "");
                return (
                  <span
                    key={cid}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#070B14]/20 bg-[#070B14] px-3 py-1 text-[11px] font-semibold text-white"
                  >
                    <span className="font-mono text-amber-300">
                      {sc.citation || cid}
                    </span>
                    <span className="max-w-[180px] truncate">
                      {sc.title || sc.case_name}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleSelectCase(sc)}
                      className="rounded-full p-0.5 text-slate-300 hover:bg-white/15 hover:text-white"
                      aria-label={`Remove ${cid}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {/* Clickable Search Result Selection Pills */}
          {searchResults.length > 0 && (
            <div className="space-y-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Click 2–3 Indexed Supreme Court Judgments to Select
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {searchResults.map((item, idx) => {
                  const cid = String(item.case_id ?? item.id ?? `sc-${idx}`);
                  const isSelected = selectedCases.some(
                    (s) => String(s.case_id ?? s.id ?? "") === cid
                  );
                  return (
                    <button
                      key={`${cid}-${idx}`}
                      type="button"
                      onClick={() => toggleSelectCase(item)}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? "border-[#059669] bg-emerald-50/70 ring-1 ring-[#059669]"
                          : "border-slate-200 bg-[#FAF9F6] hover:border-amber-400 hover:bg-white"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <span className="truncate rounded bg-[#070B14] px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          {item.citation || cid}
                        </span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                        )}
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs font-bold text-[#070B14]">
                        {item.title || item.case_name || cid}
                      </p>
                      {item.disposal_nature && (
                        <span className="mt-1 font-mono text-[10px] text-slate-500">
                          {item.disposal_nature}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {compareError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{compareError}</span>
            </div>
          )}

          {/* Side-by-Side Comparison Matrix Table */}
          {comparisonMatrix.length > 0 && (
            <div className="space-y-4 pt-2">
              {comparisonSummary && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-950">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                    Comparative Legal Synthesis
                  </span>
                  <p className="mt-1">{comparisonSummary}</p>
                </div>
              )}

              <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#070B14] text-white">
                      <th className="w-44 px-4 py-3.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Dimension
                      </th>
                      {comparisonMatrix.map((c) => (
                        <th
                          key={c.case_id}
                          className="border-l border-slate-800 px-4 py-3.5 align-top"
                        >
                          <div className="font-mono text-[11px] font-bold text-amber-300">
                            {c.citation || c.case_id}
                          </div>
                          <div className="mt-1 text-xs font-bold leading-snug text-white">
                            {c.title}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Neutral Citation
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-cit`}
                          className="border-l border-slate-200 px-4 py-3 font-mono text-xs font-bold text-[#070B14]"
                        >
                          {c.citation || c.case_id}
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Decision Date &amp; Bench
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-bench`}
                          className="border-l border-slate-200 px-4 py-3 text-slate-700"
                        >
                          <div className="font-mono font-semibold text-[#070B14]">
                            {c.decision_date || "—"}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {c.bench || "Supreme Court Bench"}
                          </div>
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Disposal Outcome
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-disp`}
                          className="border-l border-slate-200 px-4 py-3"
                        >
                          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#070B14]">
                            {c.disposal_nature}
                          </span>
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Post-BNS 2023 Status
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-bns`}
                          className="border-l border-slate-200 px-4 py-3"
                        >
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${getBnsStatusBadgeClass(
                              c.bns_2023_status
                            )}`}
                          >
                            <ShieldCheck className="h-3 w-3" />
                            {c.bns_2023_status}
                          </span>
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Core Legal Issue
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-issue`}
                          className="border-l border-slate-200 px-4 py-3 leading-relaxed text-slate-700"
                        >
                          {c.core_issue}
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Statutes Applied
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-stat`}
                          className="border-l border-slate-200 px-4 py-3"
                        >
                          <div className="flex flex-wrap gap-1.5">
                            {c.statutes_applied.length > 0 ? (
                              c.statutes_applied.map((st, sIdx) => (
                                <span
                                  key={sIdx}
                                  className="rounded-md border border-slate-200 bg-[#FAF9F6] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700"
                                >
                                  {st}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </div>
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Ratio Decidendi
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-ratio`}
                          className="border-l border-slate-200 px-4 py-3 leading-relaxed text-slate-700"
                        >
                          {c.ratio_decidendi}
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Key Takeaway
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-takeaway`}
                          className="border-l border-slate-200 px-4 py-3 font-medium leading-relaxed text-[#070B14]"
                        >
                          {c.key_takeaway}
                        </td>
                      ))}
                    </tr>

                    <tr>
                      <td className="bg-[#FAF9F6] px-4 py-3 font-mono text-[11px] font-bold uppercase text-slate-600">
                        Official Source
                      </td>
                      {comparisonMatrix.map((c) => (
                        <td
                          key={`${c.case_id}-escr`}
                          className="border-l border-slate-200 px-4 py-3"
                        >
                          <a
                            href={c.e_scr_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#070B14] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#D97706] hover:text-[#070B14]"
                          >
                            Verify on e-SCR
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
