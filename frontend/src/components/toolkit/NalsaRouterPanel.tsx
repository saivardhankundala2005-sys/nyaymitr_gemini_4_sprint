"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gavel,
  HeartHandshake,
  Loader2,
  PhoneCall,
  Printer,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { checkNalsaAdr } from "@/lib/api";

interface AdrRecommendation {
  recommended_forum: string;
  suitability: string;
  statutory_basis: string;
  benefits: string;
}

interface HelplineItem {
  name: string;
  number: string;
  portal: string;
}

interface ParsedNalsaResult {
  eligible_for_free_aid: boolean;
  matched_criteria: string[];
  legal_basis: string;
  state: string;
  adr_recommendation: AdrRecommendation;
  commercial_12a_warning: string | null;
  helplines: HelplineItem[];
  dlsa_referral_letter: string;
}

const NALSA_CATEGORIES: { id: string; label: string; section: string }[] = [
  { id: "woman", label: "Woman Applicant", section: "§ 12(c)" },
  { id: "child", label: "Child (< 18 yrs)", section: "§ 12(c)" },
  { id: "sc_st", label: "SC / ST Member", section: "§ 12(a)" },
  { id: "industrial_workman", label: "Industrial Workman", section: "§ 12(f)" },
  { id: "custody", label: "Person in Custody", section: "§ 12(g)" },
  { id: "disability", label: "Person with Disability", section: "§ 12(d)" },
  {
    id: "disaster_trafficking",
    label: "Disaster / Trafficking Victim",
    section: "§ 12(b)/(e)",
  },
];

const INDIAN_STATES = [
  "All India",
  "Delhi",
  "Maharashtra",
  "Karnataka",
  "Tamil Nadu",
  "Telangana",
  "Uttar Pradesh",
  "Gujarat",
  "West Bengal",
  "Kerala",
  "Rajasthan",
  "Madhya Pradesh",
  "Punjab",
  "Haryana",
  "Bihar",
  "Andhra Pradesh",
];

const DISPUTE_TYPES: { id: string; label: string }[] = [
  { id: "criminal_compoundable", label: "Criminal (Compoundable Offence)" },
  { id: "cheque_bounce", label: "Cheque Bounce (NI Act § 138)" },
  { id: "bank_utility", label: "Bank / Insurance / Telecom / Utility" },
  { id: "family", label: "Family / Maintenance / Custody" },
  { id: "commercial", label: "Commercial / B2B Contract Dispute" },
  { id: "consumer", label: "Consumer / E-Commerce / Real Estate" },
  { id: "other", label: "Other Civil / Property Dispute" },
];

export function NalsaRouterPanel() {
  const { byokKey, userId } = useApp();

  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    "woman",
  ]);
  const [annualIncome, setAnnualIncome] = useState<string>("240000");
  const [stateName, setStateName] = useState<string>("Delhi");
  const [disputeType, setDisputeType] = useState<string>("commercial");
  const [claimValue, setClaimValue] = useState<string>("450000");

  const [isChecking, setIsChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState<ParsedNalsaResult | null>(null);
  const [copiedLetter, setCopiedLetter] = useState(false);

  const toggleCategory = (id: string) => {
    setSelectedCategories((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setIsChecking(true);
    try {
      const incomeNum = Math.max(0, Number(annualIncome) || 0);
      const claimNum = Math.max(0, Number(claimValue) || 0);

      const raw = await checkNalsaAdr(
        {
          categories: selectedCategories,
          annual_income_inr: incomeNum,
          state: stateName,
          dispute_type: disputeType,
          claim_value_inr: claimNum,
        },
        { byokKey, userId }
      );

      const adrRaw = (raw.adr_recommendation ?? {}) as Record<string, unknown>;
      const rawHelplines = Array.isArray(raw.helplines)
        ? (raw.helplines as Record<string, unknown>[])
        : [];

      setResult({
        eligible_for_free_aid: Boolean(
          raw.eligible_for_free_aid ?? raw.eligible_free_legal_aid
        ),
        matched_criteria: Array.isArray(raw.matched_criteria)
          ? raw.matched_criteria.map(String)
          : Array.isArray(raw.eligibility_grounds)
          ? raw.eligibility_grounds.map(String)
          : [],
        legal_basis: String(
          raw.legal_basis ??
            raw.nalsa_section ??
            "Legal Services Authorities Act, 1987 — Section 12"
        ),
        state: String(raw.state ?? stateName),
        adr_recommendation: {
          recommended_forum: String(
            adrRaw.recommended_forum ??
              "District Legal Services Authority (DLSA) Lok Adalat / Mediation"
          ),
          suitability: String(adrRaw.suitability ?? "HIGH"),
          statutory_basis: String(
            adrRaw.statutory_basis ?? "Legal Services Authorities Act, 1987"
          ),
          benefits: String(adrRaw.benefits ?? ""),
        },
        commercial_12a_warning:
          typeof raw.commercial_12a_warning === "string" &&
          raw.commercial_12a_warning.trim()
            ? raw.commercial_12a_warning
            : null,
        helplines: rawHelplines.map((h) => ({
          name: String(h.name ?? "Helpline"),
          number: String(h.number ?? "15100"),
          portal: String(h.portal ?? "https://nalsa.gov.in/lsams/"),
        })),
        dlsa_referral_letter: String(raw.dlsa_referral_letter ?? ""),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "NALSA eligibility check failed. Verify the backend toolkit router is running."
      );
    } finally {
      setIsChecking(false);
    }
  };

  const handleCopyLetter = async () => {
    if (!result?.dlsa_referral_letter) return;
    try {
      await navigator.clipboard.writeText(result.dlsa_referral_letter);
      setCopiedLetter(true);
      setTimeout(() => setCopiedLetter(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePrintLetter = () => {
    if (!result?.dlsa_referral_letter || typeof window === "undefined") return;
    const printWin = window.open("", "_blank", "width=800,height=900");
    if (!printWin) return;
    const escaped = result.dlsa_referral_letter
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    printWin.document.write(`<!doctype html>
<html>
<head>
  <title>DLSA Referral Application — NyayaMitra AI</title>
  <style>
    body { font-family: Georgia, serif; max-width: 720px; margin: 40px auto; padding: 0 24px; color: #0f172a; line-height: 1.7; }
    h1 { font-size: 16px; border-bottom: 2px solid #070B14; padding-bottom: 8px; margin-bottom: 24px; text-transform: uppercase; letter-spacing: 0.05em; }
    pre { white-space: pre-wrap; font-family: Georgia, serif; font-size: 14px; }
  </style>
</head>
<body>
  <h1>District Legal Services Authority (DLSA) — Referral Application</h1>
  <pre>${escaped}</pre>
</body>
</html>`);
    printWin.document.close();
    printWin.focus();
    printWin.print();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: 60-Second NALSA § 12 Screener Form */}
      <form
        onSubmit={(e) => void handleCheck(e)}
        className="h-fit space-y-5 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm lg:col-span-5"
      >
        <div className="border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#070B14] text-emerald-400">
              <HeartHandshake className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-lg font-bold text-[#070B14]">
              NALSA § 12 &amp; Lok Adalat Router
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            60-second statutory screener for Free Legal Aid (LSA Act 1987),
            Commercial Courts § 12A mediation, and Lok Adalat eligibility.
          </p>
        </div>

        {/* Statutory Category Chips */}
        <div>
          <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
            1. Statutory Entitlement Categories (Select all that apply)
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {NALSA_CATEGORIES.map((cat) => {
              const active = selectedCategories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#059669] bg-[#059669] text-white shadow-sm"
                      : "border-slate-200 bg-[#FAF9F6] text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50"
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      active ? "text-emerald-100" : "text-slate-400"
                    }`}
                  >
                    {cat.section}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Income & State */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
              2. Annual Income (INR)
            </label>
            <input
              type="number"
              min={0}
              step={10000}
              value={annualIncome}
              onChange={(e) => setAnnualIncome(e.target.value)}
              placeholder="e.g., 240000"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-xs font-bold text-slate-900 focus:border-[#070B14] focus:bg-white focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-slate-400">
              Standard SLSA ceiling: ₹3,00,000/yr
            </p>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
              3. State / UT
            </label>
            <select
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#070B14] focus:bg-white focus:outline-none"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Dispute Type & Claim Value */}
        <div className="space-y-3">
          <div>
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
              4. Nature of Dispute
            </label>
            <select
              value={disputeType}
              onChange={(e) => setDisputeType(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#070B14] focus:bg-white focus:outline-none"
            >
              {DISPUTE_TYPES.map((dt) => (
                <option key={dt.id} value={dt.id}>
                  {dt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500">
              5. Estimated Claim / Dispute Value (INR)
            </label>
            <input
              type="number"
              min={0}
              step={25000}
              value={claimValue}
              onChange={(e) => setClaimValue(e.target.value)}
              placeholder="e.g., 450000"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-xs font-bold text-slate-900 focus:border-[#070B14] focus:bg-white focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-slate-400">
              Commercial disputes ≥ ₹3,00,000 trigger mandatory § 12A mediation.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isChecking}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#070B14] px-4 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-slate-900 disabled:opacity-60"
        >
          {isChecking ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              Evaluating NALSA § 12 &amp; ADR Track…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4 text-amber-400" />
              Check Eligibility &amp; Generate DLSA Letter
            </>
          )}
        </button>
      </form>

      {/* Right: Verdict, § 12A Banner, ADR Recommendation, Helplines & DLSA Letter */}
      <div className="space-y-5 lg:col-span-7">
        {!result ? (
          <div className="flex min-h-[480px] flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#070B14] text-emerald-400 shadow-lg">
              <ShieldCheck className="h-8 w-8" aria-hidden="true" />
            </div>
            <h3 className="font-display mt-4 text-xl font-bold text-[#070B14]">
              Free Legal Aid &amp; Pre-Litigation ADR Screener
            </h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
              Instantly verify free legal representation under{" "}
              <span className="font-mono font-bold text-[#070B14]">
                LSA Act § 12
              </span>
              , detect mandatory Commercial Courts{" "}
              <span className="font-mono font-bold text-[#D97706]">§ 12A</span>{" "}
              mediation traps, and generate a ready-to-file DLSA Referral
              Application.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-1.5 font-mono text-xs font-bold text-emerald-900">
              <PhoneCall className="h-3.5 w-3.5 text-[#059669]" />
              NALSA National Toll-Free Helpline: 15100
            </div>
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-5"
          >
            {/* Prominent Free Legal Aid Verdict Card */}
            <section
              className={`relative overflow-hidden rounded-3xl border p-6 shadow-xl ${
                result.eligible_for_free_aid
                  ? "border-emerald-500/40 bg-[#070B14] text-white"
                  : "border-slate-700 bg-[#070B14] text-white"
              }`}
            >
              <div
                className={`pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full blur-3xl ${
                  result.eligible_for_free_aid
                    ? "bg-emerald-500/20"
                    : "bg-amber-500/15"
                }`}
                aria-hidden="true"
              />
              <div className="relative space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-xs font-bold ${
                      result.eligible_for_free_aid
                        ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                        : "border-amber-400/40 bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {result.eligible_for_free_aid ? (
                      <>
                        <ShieldCheck className="h-4 w-4 text-emerald-400" />
                        ELIGIBLE FOR FREE LEGAL AID
                      </>
                    ) : (
                      <>
                        <Scale className="h-4 w-4 text-amber-400" />
                        STANDARD FEE TRACK · ADR ELIGIBLE
                      </>
                    )}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-slate-400">
                    {result.legal_basis}
                  </span>
                </div>

                {result.matched_criteria.length > 0 ? (
                  <ul className="space-y-1.5 pt-1">
                    {result.matched_criteria.map((ground, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-200"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{ground}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-300">
                    Declared income exceeds the standard ₹3,00,000 SLSA ceiling
                    and no Section 12(a)–(g) category was selected. You remain
                    fully eligible for Lok Adalat &amp; Pre-Litigation Mediation.
                  </p>
                )}
              </div>
            </section>

            {/* Commercial Courts Act § 12A Mandatory Mediation Warning Banner */}
            {result.commercial_12a_warning && (
              <section className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                    <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-200/80 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-900">
                      Commercial Courts Act, 2015 · § 12A Mandatory Trap
                    </span>
                    <p className="text-xs leading-relaxed font-medium text-rose-950">
                      {result.commercial_12a_warning}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Lok Adalat / Mediation ADR Recommendation */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Gavel className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                  <h4 className="text-sm font-bold text-[#070B14]">
                    Recommended Lok Adalat / ADR Forum
                  </h4>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-800">
                  Suitability: {result.adr_recommendation.suitability}
                </span>
              </div>
              <div className="mt-3.5 space-y-2">
                <p className="text-sm font-bold text-[#070B14]">
                  {result.adr_recommendation.recommended_forum}
                </p>
                <p className="font-mono text-[11px] font-semibold text-[#D97706]">
                  {result.adr_recommendation.statutory_basis}
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  {result.adr_recommendation.benefits}
                </p>
              </div>
            </section>

            {/* Helplines Grid */}
            {result.helplines.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-[#FAF9F6] p-5">
                <h4 className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <PhoneCall className="h-3.5 w-3.5 text-[#059669]" />
                  Verified National Legal &amp; Emergency Helplines
                </h4>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {result.helplines.map((hp) => (
                    <a
                      key={hp.name}
                      href={hp.portal}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 transition hover:border-emerald-400 hover:shadow-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#070B14]">
                          {hp.name}
                        </p>
                        <p className="font-mono text-xs font-bold text-[#059669]">
                          {hp.number}
                        </p>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* Copyable / Printable DLSA Referral Application Letter */}
            {result.dlsa_referral_letter && (
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#FAF9F6] px-5 py-3.5">
                  <h4 className="text-sm font-bold text-[#070B14]">
                    DLSA Referral Application Letter ({result.state})
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyLetter()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:border-[#070B14]"
                    >
                      {copiedLetter ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#059669]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Letter
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintLetter}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#070B14] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#D97706] hover:text-[#070B14]"
                    >
                      <Printer className="h-3.5 w-3.5 text-amber-400" />
                      Print / Save PDF
                    </button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap p-5 font-serif text-xs leading-relaxed text-slate-800">
                  {result.dlsa_referral_letter}
                </pre>
              </section>
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
}
