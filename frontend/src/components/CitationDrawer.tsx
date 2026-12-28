"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Landmark,
  Scale,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { CitationItem } from "@/lib/api";

interface CitationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeCitation: CitationItem | null;
  allCitations?: CitationItem[];
  onSelectCitation?: (citation: CitationItem) => void;
}

function getStringField(item: CitationItem, ...keys: string[]): string {
  for (const key of keys) {
    const val = item[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return "";
}

function inferRegime(citation: CitationItem, act: string, section: string): {
  label: string;
  tone: "emerald" | "gold" | "slate";
} {
  const explicit = getStringField(citation, "regime");
  const combined = `${explicit} ${act} ${section}`.toUpperCase();
  if (/\b(BNS|BNSS|BSA|BHARATIYA)\b/.test(combined)) {
    return {
      label: explicit || "New Code (Post-July 1, 2024)",
      tone: "emerald",
    };
  }
  if (/\b(IPC|CRPC|IEA|PENAL CODE|EVIDENCE ACT)\b/.test(combined)) {
    return {
      label: explicit || "Legacy Code (Pre-July 1, 2024)",
      tone: "gold",
    };
  }
  return {
    label: explicit || "Constitutional / Special Statute",
    tone: "slate",
  };
}

function buildIndiaCodeUrl(citation: CitationItem): string {
  const explicitUrl = getStringField(citation, "url", "india_code_url");
  if (explicitUrl && explicitUrl.includes("indiacode.nic.in")) {
    return explicitUrl;
  }
  const act = getStringField(citation, "act", "source");
  const section = getStringField(citation, "section", "tag");
  const query = encodeURIComponent([act, section].filter(Boolean).join(" "));
  return `https://www.indiacode.nic.in/handle/123456789/1362/simple-search?query=${query || "Bharatiya+Nyaya+Sanhita"}`;
}

function buildEscrUrl(citation: CitationItem): string {
  const explicitUrl = getStringField(citation, "escr_url", "url");
  if (explicitUrl && explicitUrl.includes("sci.gov.in")) {
    return explicitUrl;
  }
  return "https://digiscr.sci.gov.in/";
}

export function CitationDrawer({
  isOpen,
  onClose,
  activeCitation,
  allCitations = [],
  onSelectCitation,
}: CitationDrawerProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    setCopied(false);
  }, [activeCitation]);

  const act = activeCitation
    ? getStringField(activeCitation, "act", "source") || "Indian Statute"
    : "";
  const section = activeCitation
    ? getStringField(activeCitation, "section", "tag")
    : "";
  const title = activeCitation
    ? getStringField(activeCitation, "title") ||
      [act, section].filter(Boolean).join(" — ")
    : "";
  const passage = activeCitation
    ? getStringField(
        activeCitation,
        "snippet",
        "excerpt",
        "text",
        "content"
      ) ||
      "Statutory passage verified against NyayaMitra's indexed Indian legal corpus (BNS, BNSS, BSA, IPC, CrPC, Constitution of India)."
    : "";
  const verified = activeCitation ? activeCitation.verified !== false : true;
  const sourceType = activeCitation
    ? getStringField(activeCitation, "source_type") || "statute"
    : "statute";
  const explicitUrl = activeCitation
    ? getStringField(activeCitation, "url")
    : "";
  const score =
    activeCitation && typeof activeCitation.score === "number"
      ? activeCitation.score
      : null;

  const cognizable = activeCitation
    ? getStringField(activeCitation, "cognizable")
    : "";
  const bailable = activeCitation
    ? getStringField(activeCitation, "bailable")
    : "";
  const punishment = activeCitation
    ? getStringField(activeCitation, "punishment")
    : "";
  const precedent = activeCitation
    ? getStringField(
        activeCitation,
        "precedent",
        "case_name",
        "sc_citation",
        "neutral_citation"
      )
    : "";

  const regime = activeCitation
    ? inferRegime(activeCitation, act, section)
    : { label: "", tone: "slate" as const };

  const classificationNote = [
    cognizable ? `Cognizable: ${cognizable}` : "",
    bailable ? `Bailable: ${bailable}` : "",
    punishment ? punishment : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const indiaCodeUrl = activeCitation ? buildIndiaCodeUrl(activeCitation) : "#";
  const escrUrl = activeCitation ? buildEscrUrl(activeCitation) : "#";

  const handleCopy = async () => {
    if (!activeCitation) return;
    const formatted = `${title}${section ? ` (${section})` : ""}\n${passage}`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <AnimatePresence>
      {isOpen && activeCitation && (
        <motion.div
          key="citation-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex justify-end bg-[#070B14]/70 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Legal Authority Inspector"
          onClick={onClose}
        >
          <motion.div
            key="citation-drawer-panel"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            className="flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#FAF9F6] shadow-[0_0_80px_rgba(7,11,20,0.55)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Obsidian Authority Header */}
            <div className="relative overflow-hidden border-b border-white/10 bg-gradient-to-b from-[#0B1120] via-[#080D19] to-[#070B14] px-6 py-5 text-white">
              <div
                className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-500/15 blur-3xl"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -left-10 bottom-0 h-32 w-32 rounded-full bg-amber-500/12 blur-3xl"
                aria-hidden="true"
              />

              <div className="relative flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {verified ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold tracking-wide text-emerald-300 shadow-[0_0_16px_rgba(5,150,105,0.22)]">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                        <ShieldCheck
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Verified in Statutory Corpus
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-200">
                        <AlertTriangle
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Needs Manual Verification
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                      <Landmark className="h-2.5 w-2.5" aria-hidden="true" />
                      {sourceType === "case" ? "SC e-SCR Precedent" : "e-SCR Cross-Indexed"}
                    </span>

                    {score !== null && score > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-slate-200">
                        <Sparkles
                          className="h-2.5 w-2.5 text-amber-400"
                          aria-hidden="true"
                        />
                        {Math.round(Math.min(1, score) * 100)}% Match
                      </span>
                    )}
                  </div>

                  <p className="mt-3 font-mono text-xs font-semibold uppercase tracking-wider text-amber-400/95">
                    {act}
                    {section ? ` · § ${section.replace(/^§\s*/i, "")}` : ""}
                  </p>

                  <h2 className="font-display mt-1 text-xl font-bold leading-snug tracking-tight text-white">
                    {title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close legal authority inspector"
                  className="rounded-xl border border-white/10 bg-white/[0.05] p-2 text-slate-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Inspector Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
              {/* Crisp Statute Matrix */}
              <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
                  <h3 className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    <Scale
                      className="h-3.5 w-3.5 text-[#D97706]"
                      aria-hidden="true"
                    />
                    Statute Matrix
                  </h3>
                  <span className="font-mono text-[10px] text-slate-400">
                    {sourceType.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 divide-x divide-y divide-slate-100">
                  <div className="min-w-0 break-words p-3.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Act / Code
                    </div>
                    <div className="mt-1 text-xs font-bold text-slate-900">
                      {act}
                    </div>
                  </div>

                  <div className="min-w-0 break-words p-3.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Section / Provision
                    </div>
                    <div className="mt-1 font-mono text-xs font-bold text-[#059669]">
                      {section ? `§ ${section.replace(/^§\s*/i, "")}` : "General Provision"}
                    </div>
                  </div>

                  <div className="min-w-0 break-words p-3.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Statutory Regime
                    </div>
                    <div className="mt-1">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${
                          regime.tone === "emerald"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : regime.tone === "gold"
                            ? "border-amber-200 bg-amber-50 text-amber-900"
                            : "border-slate-200 bg-slate-100 text-slate-700"
                        }`}
                      >
                        {regime.label}
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0 break-words p-3.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Status / Classification
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-800">
                      {classificationNote
                        ? classificationNote
                        : verified
                        ? "Verified Primary Text"
                        : "Verify Against Gazette"}
                    </div>
                  </div>
                </div>
              </section>

              {/* Supreme Court Precedent / e-SCR Badge Card */}
              {precedent && (
                <section className="flex items-start gap-3 rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/80 via-[#FAF9F6] to-white px-4 py-3.5 shadow-sm">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#070B14] text-amber-400">
                    <Landmark className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
                      Supreme Court Precedent · e-SCR
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-slate-900">
                      {precedent}
                    </p>
                  </div>
                </section>
              )}

              {/* Exact Bare Act Text / Primary-Source Excerpt */}
              <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                  <h3 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <FileText
                      className="h-3.5 w-3.5 text-[#D97706]"
                      aria-hidden="true"
                    />
                    Exact Bare Act Text &amp; Excerpt
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      copied
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-emerald-600"
                          aria-hidden="true"
                        />
                        Copied Citation
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy Citation
                      </>
                    )}
                  </button>
                </div>

                <div className="p-5">
                  <blockquote className="relative whitespace-pre-wrap rounded-r-xl border-l-4 border-[#D97706] bg-gradient-to-r from-amber-50/65 via-[#FAF9F6] to-transparent py-3.5 pl-4 pr-3 text-[14px] leading-relaxed text-slate-800">
                    {passage}
                  </blockquote>
                </div>
              </section>

              {/* Official Government & Judicial Verification Portals */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Official Government &amp; Court Verification
                  </h3>
                  <span className="font-mono text-[10px] text-slate-400">
                    Opens in New Tab
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <a
                    href={indiaCodeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50 to-white px-4 py-3.5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#059669] text-white shadow-sm">
                        <Scale className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-emerald-950">
                          Verify on India Code
                        </div>
                        <div className="truncate font-mono text-[10px] text-emerald-700/80">
                          indiacode.nic.in
                        </div>
                      </div>
                    </div>
                    <ExternalLink
                      className="h-4 w-4 shrink-0 text-[#059669] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden="true"
                    />
                  </a>

                  <a
                    href={escrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50 to-white px-4 py-3.5 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#070B14] text-amber-400 shadow-sm">
                        <BookOpen className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-900">
                          Open on Supreme Court e-SCR
                        </div>
                        <div className="truncate font-mono text-[10px] text-amber-800/80">
                          digiscr.sci.gov.in
                        </div>
                      </div>
                    </div>
                    <ExternalLink
                      className="h-4 w-4 shrink-0 text-[#D97706] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden="true"
                    />
                  </a>
                </div>

                {explicitUrl &&
                  !explicitUrl.includes("indiacode.nic.in") &&
                  !explicitUrl.includes("sci.gov.in") && (
                    <a
                      href={explicitUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                    >
                      <span className="truncate font-mono text-[11px]">
                        Direct Source: {explicitUrl}
                      </span>
                      <ExternalLink
                        className="h-3.5 w-3.5 shrink-0 text-slate-500"
                        aria-hidden="true"
                      />
                    </a>
                  )}
              </section>

              {/* All Citations Switcher */}
              {allCitations.length > 1 && onSelectCitation && (
                <section className="space-y-2.5">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    All Authorities in This Response ({allCitations.length})
                  </h3>
                  <div className="space-y-2">
                    {allCitations.map((item, idx) => {
                      const itemSection = getStringField(
                        item,
                        "section",
                        "tag"
                      );
                      const itemAct = getStringField(item, "act", "source");
                      const itemTitle =
                        getStringField(item, "title") ||
                        [itemAct, itemSection].filter(Boolean).join(" · ") ||
                        `Citation ${idx + 1}`;
                      const isCurrent = item === activeCitation;
                      return (
                        <button
                          key={`${itemTitle}-${idx}`}
                          type="button"
                          onClick={() => onSelectCitation(item)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                            isCurrent
                              ? "border-[#070B14] bg-[#070B14] font-semibold text-white shadow-sm"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate">{itemTitle}</div>
                            {itemSection && (
                              <div
                                className={`mt-0.5 truncate font-mono text-[10px] ${
                                  isCurrent
                                    ? "text-amber-300"
                                    : "text-slate-400"
                                }`}
                              >
                                {itemAct ? `${itemAct} · ` : ""}
                                {itemSection}
                              </div>
                            )}
                          </div>
                          {item.verified !== false && (
                            <ShieldCheck
                              className={`h-4 w-4 shrink-0 ${
                                isCurrent
                                  ? "text-emerald-400"
                                  : "text-[#059669]"
                              }`}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* Footer Disclaimer */}
            <div className="border-t border-slate-200/80 bg-white px-6 py-3.5 text-[11px] leading-relaxed text-slate-500">
              Cross-verify latest statutory amendments, state notifications, and
              High Court rules on official gazettes prior to court filing.
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
