"use client";

import React, { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  FileText,
  Loader2,
  Mail,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { scanContract } from "@/lib/api";

type DocTypeId =
  | "rental_lease"
  | "employment_bond"
  | "digital_loan_kfs"
  | "general_contract";

interface ParsedClause {
  clause_title: string;
  risk: "RED" | "AMBER" | "GREEN";
  quoted_span: string;
  statutory_anchor: string;
  plain_explanation: string;
  counter_clause: string;
}

interface ParsedScanResult {
  doc_type: string;
  overall_risk: "HIGH" | "MEDIUM" | "LOW";
  summary: string;
  clauses: ParsedClause[];
  pushback_notice: string;
}

const DOC_TYPES: {
  id: DocTypeId;
  label: string;
  hint: string;
  statute: string;
}[] = [
  {
    id: "rental_lease",
    label: "Rental Lease",
    hint: "Deposit, eviction & notice traps",
    statute: "TPA 1882 · Model Tenancy Act",
  },
  {
    id: "employment_bond",
    label: "Employment Bond",
    hint: "Non-compete & penalty clauses",
    statute: "ICA § 27 & § 74",
  },
  {
    id: "digital_loan_kfs",
    label: "Digital Loan / KFS",
    hint: "APR, cooling-off & recovery",
    statute: "RBI Digital Lending Directions",
  },
  {
    id: "general_contract",
    label: "General Contract",
    hint: "Arbitration, indemnity & restraint",
    statute: "ICA § 23 / 28 / 74",
  },
];

const SAMPLE_PREDATORY_TEXT = `LEAVE AND LICENSE & EMPLOYMENT BOND COMBINED SAMPLE:

1. SECURITY DEPOSIT & ARBITRARY FORFEITURE: The Tenant shall pay an interest-free security deposit equivalent to 11 (Eleven) months' rent (₹4,40,000). The Landlord reserves the sole and absolute right to forfeit 100% of the security deposit without itemised bills if the Tenant vacates for any reason before 24 months, and the Landlord may enter the premises at any hour without prior notice and disconnect water/electricity upon 2 days' rent delay.

2. POST-EMPLOYMENT NON-COMPETE & LIQUIDATED PENALTY: The Employee hereby agrees that upon resignation or termination for any reason, the Employee shall NOT join any competing software, fintech, or consulting company anywhere in India for a period of 3 (Three) years. In addition, leaving before 36 months triggers an automatic liquidated bond penalty of ₹10,00,000 (Rupees Ten Lakhs) payable immediately, failing which the Employer shall withhold relieving letters and earned salary.

3. UNILATERAL ARBITRATION & WAIVER OF COURTS: Any dispute arising hereunder shall be adjudicated solely by an Arbitrator unilaterally appointed by the Managing Director of the Company, whose decision shall be final and binding, and the Counterparty waives all rights to approach any civil or consumer court in India.

4. MAINTENANCE & RECEIPTS: The Landlord shall provide stamped monthly rent receipts upon payment via bank transfer and bear structural plumbing repairs exceeding ₹5,000.`;

function getRiskBadgeClasses(risk: "HIGH" | "MEDIUM" | "LOW") {
  if (risk === "HIGH") {
    return "border-rose-400/40 bg-rose-500/15 text-rose-300";
  }
  if (risk === "LOW") {
    return "border-emerald-400/40 bg-emerald-500/15 text-emerald-300";
  }
  return "border-amber-400/40 bg-amber-500/15 text-amber-300";
}

function getClausePalette(risk: "RED" | "AMBER" | "GREEN") {
  if (risk === "RED") {
    return {
      card: "border-rose-200/90 bg-gradient-to-br from-white to-rose-50/50",
      rail: "bg-rose-600",
      pill: "border-rose-200 bg-rose-100 text-rose-800",
      quote: "border-l-rose-500 bg-rose-50/70 text-rose-950",
      icon: AlertOctagon,
      iconColor: "text-rose-600",
      label: "RED · PREDATORY / VOID",
    };
  }
  if (risk === "GREEN") {
    return {
      card: "border-emerald-200/90 bg-gradient-to-br from-white to-emerald-50/40",
      rail: "bg-emerald-600",
      pill: "border-emerald-200 bg-emerald-100 text-emerald-800",
      quote: "border-l-emerald-500 bg-emerald-50/70 text-emerald-950",
      icon: CheckCircle2,
      iconColor: "text-emerald-600",
      label: "GREEN · FAIR / PROTECTIVE",
    };
  }
  return {
    card: "border-amber-200/90 bg-gradient-to-br from-white to-amber-50/50",
    rail: "bg-amber-500",
    pill: "border-amber-200 bg-amber-100 text-amber-900",
    quote: "border-l-amber-500 bg-amber-50/70 text-amber-950",
    icon: AlertTriangle,
    iconColor: "text-amber-600",
    label: "AMBER · NEGOTIABLE RISK",
  };
}

export function ContractScannerPanel() {
  const { language, byokKey, userId } = useApp();

  const [docType, setDocType] = useState<DocTypeId>("employment_bond");
  const [text, setText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState<ParsedScanResult | null>(null);
  const [copiedPushback, setCopiedPushback] = useState(false);
  const [copiedClauseIdx, setCopiedClauseIdx] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    if (!result) return { red: 0, amber: 0, green: 0 };
    return result.clauses.reduce(
      (acc, c) => {
        if (c.risk === "RED") acc.red += 1;
        else if (c.risk === "GREEN") acc.green += 1;
        else acc.amber += 1;
        return acc;
      },
      { red: 0, amber: 0, green: 0 }
    );
  }, [result]);

  const handleLoadSample = () => {
    setDocType("employment_bond");
    setSelectedFile(null);
    setText(SAMPLE_PREDATORY_TEXT);
    setErrorMsg("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      setSelectedFile(file);
      setErrorMsg("");
    }
  };

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile && !text.trim()) {
      setErrorMsg(
        "Upload a PDF/image contract or paste clause text (or click Load Sample Predatory Lease/Bond)."
      );
      return;
    }

    setErrorMsg("");
    setIsScanning(true);
    try {
      const formData = new FormData();
      if (selectedFile) {
        formData.append("file", selectedFile, selectedFile.name);
      }
      if (text.trim()) {
        formData.append("text", text.trim());
      }
      formData.append("doc_type", docType);
      formData.append("language", language);

      const raw = await scanContract(formData, { byokKey, userId });

      const overallRaw = String(
        raw.overall_risk ?? raw.risk_rating ?? "MEDIUM"
      ).toUpperCase();
      const overall_risk: "HIGH" | "MEDIUM" | "LOW" =
        overallRaw === "HIGH" || overallRaw === "LOW" ? overallRaw : "MEDIUM";

      const rawClauses = Array.isArray(raw.clauses)
        ? (raw.clauses as Record<string, unknown>[])
        : Array.isArray(raw.red_flags)
        ? (raw.red_flags as Record<string, unknown>[])
        : [];

      const clauses: ParsedClause[] = rawClauses.map((c, idx) => {
        const rawRisk = String(c.risk ?? c.risk_level ?? "AMBER").toUpperCase();
        const risk: "RED" | "AMBER" | "GREEN" =
          rawRisk === "RED" || rawRisk === "HIGH"
            ? "RED"
            : rawRisk === "GREEN" || rawRisk === "LOW"
            ? "GREEN"
            : "AMBER";
        return {
          clause_title: String(c.clause_title ?? c.clause ?? `Clause ${idx + 1}`),
          risk,
          quoted_span: String(c.quoted_span ?? c.clause ?? ""),
          statutory_anchor: String(
            c.statutory_anchor ?? c.statutory_reference ?? "Indian Contract Act, 1872"
          ),
          plain_explanation: String(c.plain_explanation ?? c.issue ?? ""),
          counter_clause: String(
            c.counter_clause ?? c.suggested_revision ?? ""
          ),
        };
      });

      setResult({
        doc_type: String(raw.doc_type ?? docType),
        overall_risk,
        summary: String(raw.summary ?? ""),
        clauses,
        pushback_notice: String(raw.pushback_notice ?? ""),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Contract scan failed. Please verify the backend toolkit router is running."
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleCopyText = async (value: string, target: "pushback" | number) => {
    try {
      await navigator.clipboard.writeText(value);
      if (target === "pushback") {
        setCopiedPushback(true);
        setTimeout(() => setCopiedPushback(false), 2000);
      } else {
        setCopiedClauseIdx(target);
        setTimeout(() => setCopiedClauseIdx(null), 2000);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Contract Upload & Clause Input */}
      <form
        onSubmit={(e) => void handleScan(e)}
        className="h-fit space-y-5 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm lg:col-span-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#070B14] text-amber-400">
                <FileSearch className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-lg font-bold text-[#070B14]">
                Contract Shield Scanner
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              ContractNLI-style Red / Amber / Green audit under Indian Contract
              Act &amp; RBI KFS norms.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
            Load Sample Predatory Lease/Bond
          </button>
        </div>

        {/* Document Type Pills */}
        <div>
          <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
            1. Agreement Category
          </label>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {DOC_TYPES.map((dt) => {
              const active = docType === dt.id;
              return (
                <button
                  key={dt.id}
                  type="button"
                  onClick={() => setDocType(dt.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-[#070B14] bg-[#070B14] text-white shadow-md"
                      : "border-slate-200 bg-[#FAF9F6] text-slate-800 hover:border-amber-400/60 hover:bg-white"
                  }`}
                >
                  <span className="text-xs font-bold">{dt.label}</span>
                  <span
                    className={`mt-0.5 text-[10px] ${
                      active ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    {dt.hint}
                  </span>
                  <span
                    className={`mt-1.5 font-mono text-[9px] font-semibold ${
                      active ? "text-amber-300" : "text-[#059669]"
                    }`}
                  >
                    {dt.statute}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* File Upload Dropzone */}
        <div>
          <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
            2. Upload PDF / Image Agreement (Optional)
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/*,.txt"
            onChange={handleFileChange}
            className="hidden"
          />
          {selectedFile ? (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-[#059669]" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-emerald-950">
                    {selectedFile.name}
                  </p>
                  <p className="font-mono text-[10px] text-emerald-700">
                    {(selectedFile.size / 1024).toFixed(1)} KB · Ready for scan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-100"
                aria-label="Remove uploaded file"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-[#FAF9F6] px-4 py-3.5 text-xs font-semibold text-slate-600 transition hover:border-[#D97706] hover:bg-amber-50/40 hover:text-[#070B14]"
            >
              <Upload className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              <span>Click to attach PDF, photo, or scanned lease</span>
            </button>
          )}
        </div>

        {/* Pasted Clause Text */}
        <div>
          <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
            3. Or Paste Contract Clauses Directly
          </label>
          <textarea
            rows={7}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste security deposit, non-compete bond, loan APR/KFS, or arbitration clauses here..."
            className="mt-2 w-full rounded-xl border border-slate-200 bg-[#FAF9F6] p-3.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#070B14] focus:bg-white focus:outline-none"
          />
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isScanning}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#070B14] px-4 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-slate-900 disabled:opacity-60"
        >
          {isScanning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              Scanning Clauses Against Indian Law…
            </>
          ) : (
            <>
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              Run Red-Flag Contract Audit
            </>
          )}
        </button>
      </form>

      {/* Right: ContractNLI Results & Pushback Email */}
      <div className="space-y-5 lg:col-span-7">
        {!result ? (
          <div className="flex min-h-[480px] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#070B14] text-amber-400 shadow-lg">
              <Scale className="h-8 w-8" aria-hidden="true" />
            </div>
            <h3 className="font-display mt-4 text-xl font-bold text-[#070B14]">
              Zero-Jargon Indian Contract Audit
            </h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
              Upload a rental agreement, employment bond, or digital loan KFS —
              or click{" "}
              <span className="font-bold text-[#D97706]">
                Load Sample Predatory Lease/Bond
              </span>{" "}
              to inspect exact void clauses under ICA § 23 / 27 / 74 and generate
              a ready-to-send pushback notice.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {[
                "ICA § 27 Void Non-Compete",
                "ICA § 74 Unconscionable Penalty",
                "RBI KFS & Cooling-Off",
                "Perkins Eastman Arbitration Trap",
              ].map((pill) => (
                <span
                  key={pill}
                  className="rounded-full border border-slate-200 bg-[#FAF9F6] px-3 py-1 font-mono text-[10px] font-semibold text-slate-600"
                >
                  {pill}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-5"
          >
            {/* Obsidian Overall Risk Verdict Header */}
            <section className="relative overflow-hidden rounded-3xl border border-slate-800 bg-[#070B14] p-6 text-white shadow-xl">
              <div
                className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-amber-500/15 blur-3xl"
                aria-hidden="true"
              />
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold ${getRiskBadgeClasses(
                        result.overall_risk
                      )}`}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      OVERALL RISK: {result.overall_risk}
                    </span>
                    <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-slate-300">
                      {result.doc_type.replace(/_/g, " ")}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Executive Risk Summary
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {result.summary}
                  </p>
                </div>

                {/* Clause Risk Counter Strip */}
                <div className="flex shrink-0 items-center gap-2">
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-center">
                    <div className="font-mono text-base font-bold text-rose-300">
                      {counts.red}
                    </div>
                    <div className="font-mono text-[9px] uppercase text-rose-200/80">
                      Red
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center">
                    <div className="font-mono text-base font-bold text-amber-300">
                      {counts.amber}
                    </div>
                    <div className="font-mono text-[9px] uppercase text-amber-200/80">
                      Amber
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center">
                    <div className="font-mono text-base font-bold text-emerald-300">
                      {counts.green}
                    </div>
                    <div className="font-mono text-[9px] uppercase text-emerald-200/80">
                      Green
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* ContractNLI Red / Amber / Green Clause Cards */}
            <div className="space-y-3.5">
              {result.clauses.map((clause, idx) => {
                const pal = getClausePalette(clause.risk);
                const Icon = pal.icon;
                return (
                  <article
                    key={`${clause.clause_title}-${idx}`}
                    className={`relative overflow-hidden rounded-2xl border p-5 shadow-sm ${pal.card}`}
                  >
                    <div
                      className={`absolute bottom-0 left-0 top-0 w-1.5 ${pal.rail}`}
                      aria-hidden="true"
                    />
                    <div className="pl-2 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon className={`h-4 w-4 shrink-0 ${pal.iconColor}`} />
                          <h4 className="text-sm font-bold text-[#070B14]">
                            {clause.clause_title}
                          </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${pal.pill}`}
                          >
                            {pal.label}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#070B14] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                            <ShieldCheck className="h-3 w-3 text-emerald-400" />
                            {clause.statutory_anchor}
                          </span>
                        </div>
                      </div>

                      {clause.quoted_span && (
                        <blockquote
                          className={`rounded-r-xl border-l-4 px-3.5 py-2.5 font-mono text-[11px] leading-relaxed ${pal.quote}`}
                        >
                          &ldquo;{clause.quoted_span}&rdquo;
                        </blockquote>
                      )}

                      <p className="text-xs leading-relaxed text-slate-700">
                        {clause.plain_explanation}
                      </p>

                      {clause.counter_clause && (
                        <div className="rounded-xl border border-emerald-200/80 bg-white/90 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#059669]">
                              Suggested Balanced Counter-Clause
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyText(clause.counter_clause, idx)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#FAF9F6] px-2 py-1 text-[10px] font-bold text-slate-700 transition hover:border-emerald-400 hover:text-emerald-800"
                            >
                              {copiedClauseIdx === idx ? (
                                <>
                                  <Check className="h-3 w-3 text-[#059669]" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy Clause
                                </>
                              )}
                            </button>
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-800">
                            {clause.counter_clause}
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Copyable Pushback Email / Counter-Notice Card */}
            {result.pushback_notice && (
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#FAF9F6] px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                    <h4 className="text-sm font-bold text-[#070B14]">
                      Ready-to-Send Pushback Email / Counter-Notice
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(result.pushback_notice, "pushback")
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#070B14] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#D97706] hover:text-[#070B14]"
                  >
                    {copiedPushback ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied Pushback Notice
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-amber-400" />
                        Copy Pushback Email
                      </>
                    )}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap p-5 font-sans text-xs leading-relaxed text-slate-800">
                  {result.pushback_notice}
                </pre>
              </section>
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
}
