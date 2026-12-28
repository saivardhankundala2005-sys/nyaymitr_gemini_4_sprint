"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  FileSearch,
  Gavel,
  Loader2,
  MessageSquareText,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  API_BASE_URL,
  CaseRecord,
  createCase,
  CrosswalkItem,
  deleteCase,
  getCases,
  searchCrosswalk,
} from "@/lib/api";

const CASE_STATUSES = ["All", "Active", "Pending", "Bail Stage", "Closed"];

export default function MyCasesPage() {
  const { t, byokKey, userId } = useApp();

  // Cases CRUD state
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [casesError, setCasesError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Create case drawer/modal state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState("Criminal (BNS / BNSS)");
  const [newCnr, setNewCnr] = useState("");
  const [newStatus, setNewStatus] = useState("Active");
  const [newSections, setNewSections] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [creating, setCreating] = useState(false);

  // IPC <-> BNS Crosswalk Lookup Widget state
  const [cwQuery, setCwQuery] = useState("IPC 420");
  const [cwResults, setCwResults] = useState<CrosswalkItem[]>([]);
  const [cwLoading, setCwLoading] = useState(false);
  const [cwError, setCwError] = useState("");

  const fetchCasesList = async () => {
    setLoadingCases(true);
    setCasesError("");
    try {
      const list = await getCases({ byokKey, userId });
      setCases(list);
    } catch (err) {
      setCasesError(
        err instanceof Error
          ? err.message
          : "Could not load your cases from the backend."
      );
    } finally {
      setLoadingCases(false);
    }
  };

  useEffect(() => {
    void fetchCasesList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setCasesError("");
    try {
      const sections = newSections
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const created = await createCase(
        {
          title: newTitle.trim(),
          case_type: newType,
          cnr: newCnr.trim().toUpperCase() || undefined,
          status: newStatus,
          summary: newSummary.trim() || undefined,
          sections,
        },
        { byokKey, userId }
      );
      setCases((prev) => [created, ...prev]);
      setNewTitle("");
      setNewCnr("");
      setNewSections("");
      setNewSummary("");
      setShowCreateForm(false);
    } catch (err) {
      setCasesError(
        err instanceof Error ? err.message : "Failed to create case."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    setDeletingId(caseId);
    setCasesError("");
    try {
      await deleteCase(caseId, { byokKey, userId });
      setCases((prev) => prev.filter((c) => c.id !== caseId));
    } catch (err) {
      setCasesError(
        err instanceof Error ? err.message : "Failed to delete case."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleSearchCrosswalk = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? cwQuery).trim();
    if (!q) return;
    setCwQuery(q);
    setCwLoading(true);
    setCwError("");
    try {
      let items = await searchCrosswalk(q, { byokKey, userId });
      // Fallback: backend /api/crosswalk returns { matches: [...] }
      if (items.length === 0) {
        const res = await fetch(
          `${API_BASE_URL}/api/crosswalk?q=${encodeURIComponent(q)}`,
          {
            headers: {
              ...(byokKey ? { "X-Gemini-Api-Key": byokKey } : {}),
              ...(userId ? { "X-User-Id": userId } : {}),
            },
          }
        );
        if (res.ok) {
          const raw = await res.json();
          if (Array.isArray(raw?.matches)) {
            items = raw.matches as CrosswalkItem[];
          }
        }
      }
      setCwResults(items);
    } catch (err) {
      setCwError(
        err instanceof Error ? err.message : "Crosswalk lookup unavailable."
      );
    } finally {
      setCwLoading(false);
    }
  };

  useEffect(() => {
    void handleSearchCrosswalk("IPC 420");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredCases = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    return cases.filter((c) => {
      const matchesStatus =
        statusFilter === "All" ||
        String(c.status ?? "Active").toLowerCase() ===
          statusFilter.toLowerCase();
      if (!matchesStatus) return false;
      if (!needle) return true;
      const haystack = [
        c.title,
        c.case_type,
        c.cnr,
        c.summary,
        ...(c.sections ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [cases, searchTerm, statusFilter]);

  const kpiStats = useMemo(() => {
    const activeCount = cases.filter((c) => {
      const st = String(c.status ?? "Active").toLowerCase();
      return st === "active" || st === "bail stage";
    }).length;
    const cnrCount = cases.filter((c) => Boolean(c.cnr?.trim())).length;
    const sectionTotal = cases.reduce((acc, c) => {
      const list = Array.isArray(c.sections)
        ? c.sections
        : Array.isArray(c.statutes)
        ? (c.statutes as string[])
        : [];
      return acc + list.length;
    }, 0);

    return [
      {
        label: "Total Matters",
        value: cases.length,
        tone: "text-white",
      },
      {
        label: "Active / Bail Stage",
        value: activeCount,
        tone: "text-emerald-400",
      },
      {
        label: "Linked eCourts CNRs",
        value: cnrCount,
        tone: "text-amber-300",
      },
      {
        label: "Statutes Tracked",
        value: sectionTotal,
        tone: "text-sky-300",
      },
    ];
  }, [cases]);

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Obsidian Header + Bento Case Count KPI Strip */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#070B14] text-white shadow-xl">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                  <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.pages.cases.badge}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
                  Workspace: {userId}
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {t.pages.cases.title}
              </h1>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                {t.pages.cases.subtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D97706] via-amber-500 to-[#B45309] px-5 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-amber-950/40 ring-1 ring-amber-300/40 transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t.actions.newCase}
            </button>
          </div>

          {/* 4-Tile KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {kpiStats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-800 bg-[#0B1120]/90 px-4 py-3"
              >
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {stat.label}
                </span>
                <p
                  className={`mt-1 font-mono text-2xl font-bold tabular-nums ${stat.tone}`}
                >
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Sleek Slide-Over Drawer Modal for Creating New Legal Matter */}
      {showCreateForm && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#070B14]/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create New Legal Matter"
          onClick={() => setShowCreateForm(false)}
        >
          <div
            className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#070B14] px-6 py-4 text-white">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  New Case Dossier
                </span>
                <h2 className="text-base font-bold">Create New Legal Matter</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                aria-label="Close create case drawer"
                className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCreateCase(e)}
              className="flex flex-1 flex-col justify-between overflow-y-auto p-6 space-y-5"
            >
              <div className="space-y-4">
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Case Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g., Cyber Fraud UPI Recovery — FIR 248/2024"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs font-medium text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Category
                    </label>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs font-medium text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                    >
                      <option>Criminal (BNS / BNSS)</option>
                      <option>Civil / Property</option>
                      <option>Cheque Bounce (NI Act §138)</option>
                      <option>Consumer Protection</option>
                      <option>Family / Matrimonial</option>
                      <option>Cyber / IT Act</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Status
                    </label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 text-xs font-medium text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                    >
                      {CASE_STATUSES.filter((s) => s !== "All").map((st) => (
                        <option key={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    eCourts 16-Digit CNR (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={newCnr}
                    onChange={(e) => setNewCnr(e.target.value.toUpperCase())}
                    placeholder="DLST010012342024"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 font-mono text-xs font-bold tracking-wider text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Cited Sections (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={newSections}
                    onChange={(e) => setNewSections(e.target.value)}
                    placeholder="BNS 318(4), BNSS 482, IT Act 66D"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 font-mono text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Case Summary / Key Facts
                  </label>
                  <textarea
                    rows={4}
                    value={newSummary}
                    onChange={(e) => setNewSummary(e.target.value)}
                    placeholder="Summarize incident dates, police station/court, and key relief sought..."
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3.5 text-xs leading-relaxed text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#070B14] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-slate-900 disabled:opacity-60"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {t.actions.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Main Bento Layout: Left Cases Workspace (7 cols) + Right IPC<->BNS Live Crosswalk Lookup (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cases List Column */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search your cases by title, CNR, or section..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {CASE_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    statusFilter === st
                      ? "bg-[#070B14] text-amber-300"
                      : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {casesError && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[#D97706]"
                aria-hidden="true"
              />
              <span>{casesError}</span>
            </div>
          )}

          {loadingCases ? (
            <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-xs text-slate-500 shadow-sm">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#D97706]" />
              Loading your isolated workspace…
            </div>
          ) : filteredCases.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#070B14] text-amber-400">
                <Briefcase className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-bold text-[#0F172A]">
                {cases.length === 0
                  ? "No Saved Cases Yet"
                  : "No Cases Match Your Filter"}
              </h3>
              <p className="mt-1.5 text-xs text-slate-500">
                Create a personal dossier to organize FIRs, CNRs, and launch
                directly into Copilot, Outcome Analytics, or FIR Studio.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#070B14] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-900"
              >
                <Plus
                  className="h-3.5 w-3.5 text-amber-400"
                  aria-hidden="true"
                />
                Create First Case
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredCases.map((c) => {
                const sectionsList = Array.isArray(c.sections)
                  ? c.sections
                  : Array.isArray(c.statutes)
                  ? (c.statutes as string[])
                  : [];
                const copilotHref = `/chat?case_id=${encodeURIComponent(
                  c.id
                )}&q=${encodeURIComponent(
                  `Analyze my case "${c.title}": ${c.summary || ""}`
                )}`;
                const predictHref = `/predict?case_type=${encodeURIComponent(
                  c.case_type || ""
                )}&sections=${encodeURIComponent(
                  sectionsList.join(", ")
                )}&facts=${encodeURIComponent(c.summary || c.title)}`;

                return (
                  <article
                    key={c.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-amber-300 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                            {c.status || "Active"}
                          </span>
                          {Boolean(c.case_type || c.category) && (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                              {String(c.case_type || c.category)}
                            </span>
                          )}
                          {c.cnr && (
                            <span className="rounded-md bg-[#070B14] px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-amber-300">
                              {c.cnr}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2.5 text-base font-bold tracking-tight text-[#0F172A]">
                          {c.title}
                        </h3>
                        {c.summary && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {c.summary}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={deletingId === c.id}
                        onClick={() => void handleDeleteCase(c.id)}
                        aria-label={`Delete ${c.title}`}
                        className="rounded-xl border border-slate-200 p-2 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        {deletingId === c.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {sectionsList.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {sectionsList.map((sec) => (
                          <span
                            key={sec}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700"
                          >
                            {sec}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Quick-Jump Action Pills */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                      <Link
                        href={copilotHref}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#070B14] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800"
                      >
                        <MessageSquareText
                          className="h-3.5 w-3.5 text-amber-400"
                          aria-hidden="true"
                        />
                        Ask Copilot
                      </Link>
                      <Link
                        href={predictHref}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
                      >
                        <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                        Estimate Odds
                      </Link>
                      <Link
                        href="/fir"
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                      >
                        <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                        Analyze FIR
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Instant Interactive IPC <-> BNS Live Crosswalk Lookup Card */}
        <aside className="min-w-0 space-y-4 lg:col-span-5">
          <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070B14] text-white shadow-xl">
            <div className="border-b border-slate-800 bg-[#0B1120] px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Scale
                    className="h-4 w-4 text-amber-400"
                    aria-hidden="true"
                  />
                  <h2 className="text-sm font-bold tracking-tight text-white">
                    IPC ↔ BNS Live Crosswalk Lookup
                  </h2>
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  LIVE
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Instant statutory mapping across India&apos;s July 1, 2024
                criminal code transition (IPC/CrPC/IEA → BNS/BNSS/BSA).
              </p>
            </div>

            <div className="space-y-4 p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearchCrosswalk();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={cwQuery}
                  onChange={(e) => setCwQuery(e.target.value)}
                  placeholder="e.g., IPC 420, BNS 103, CrPC 438..."
                  className="flex-1 rounded-xl border border-slate-700 bg-[#0B1120] px-3.5 py-2.5 font-mono text-xs font-semibold text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={cwLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D97706] to-amber-500 px-4 py-2.5 text-xs font-extrabold text-[#070B14] transition hover:brightness-110 disabled:opacity-60"
                >
                  {cwLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Lookup
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {["IPC 420", "IPC 302", "CrPC 438", "CrPC 41A", "IEA 65B"].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => void handleSearchCrosswalk(preset)}
                      className={`rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                        cwQuery.toUpperCase() === preset
                          ? "border-amber-400 bg-amber-500/20 text-amber-300"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/50 hover:text-amber-200"
                      }`}
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>

              {cwError && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {cwError}
                </div>
              )}

              <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
                {cwResults.length === 0 && !cwLoading ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Enter an IPC, BNS, CrPC, BNSS, IEA, or BSA section number or
                    offence keyword.
                  </p>
                ) : (
                  cwResults.slice(0, 8).map((item, idx) => {
                    const legacyLabel = item.ipc_section
                      ? `IPC ${item.ipc_section}`
                      : item.crpc_section
                      ? `CrPC ${item.crpc_section}`
                      : item.iea_section
                      ? `IEA ${item.iea_section}`
                      : String(
                          item.old_code
                            ? `${item.old_code} ${item.old_section ?? ""}`
                            : item.legacy_section ?? "Legacy Code"
                        );
                    const newLabel = item.bns_section
                      ? `BNS ${item.bns_section}`
                      : item.bnss_section
                      ? `BNSS ${item.bnss_section}`
                      : item.bsa_section
                      ? `BSA ${item.bsa_section}`
                      : String(
                          item.new_code
                            ? `${item.new_code} ${item.new_section ?? ""}`
                            : item.new_section ?? "New Code"
                        );

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5 text-xs transition hover:border-amber-500/40"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-200">
                            {legacyLabel}
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-amber-400"
                            aria-hidden="true"
                          />
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                            <ShieldCheck className="h-3 w-3 text-emerald-400" />
                            {newLabel}
                          </span>
                        </div>
                        {Boolean(item.title || item.subject) && (
                          <h4 className="mt-2 font-bold text-white">
                            {String(item.title || item.subject)}
                          </h4>
                        )}
                        {Boolean(
                          item.summary || item.change_notes || item.changes
                        ) && (
                          <p className="mt-1 leading-relaxed text-slate-400">
                            {String(
                              item.change_notes || item.changes || item.summary
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
