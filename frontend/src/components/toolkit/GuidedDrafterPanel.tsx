"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSignature,
  FileText,
  Loader2,
  Scale,
  ShieldAlert,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  downloadDraftPdf,
  generateLegalDraft,
  type LegalDraftResponse,
} from "@/lib/api";

type DraftTrackId =
  | "zero_fir"
  | "sec138_notice"
  | "rti_application"
  | "consumer_ejagriti"
  | "default_bail_bnss187";

interface DraftTrackMeta {
  id: DraftTrackId;
  title: string;
  subtitle: string;
  statute: string;
  forumPlaceholder: string;
  amountPlaceholder: string;
  sample: {
    applicant_name: string;
    respondent_name: string;
    police_station_or_forum: string;
    incident_date: string;
    amount_or_details: string;
    facts: string;
  };
}

const DRAFT_TRACKS: DraftTrackMeta[] = [
  {
    id: "zero_fir",
    title: "Zero FIR / e-FIR",
    subtitle: "Cognizable criminal complaint anywhere in India",
    statute: "BNSS § 173",
    forumPlaceholder: "SHO, Cyber Crime Police Station / Local Police Station",
    amountPlaceholder: "₹1,45,000 defrauded via UPI Ref #4219837461",
    sample: {
      applicant_name: "Rohan Deshmukh",
      respondent_name: "Unknown impersonator (+91-98XXX-XXXXX / UPI handle kyc.verify@okaxis)",
      police_station_or_forum: "Station House Officer, Indiranagar Police Station, Bengaluru",
      incident_date: "2026-03-14",
      amount_or_details: "₹1,45,000 siphoned across 3 UPI transfers (UTR 607318492011)",
      facts:
        "On 14 March 2026 at 11:20 AM, I received a call from an individual impersonating an official from my bank claiming my KYC was suspended. Under inducement and threat of immediate account freeze, the caller sent an APK link and extracted OTPs, debiting ₹1,45,000 from my savings account across three unauthorized UPI transactions within 8 minutes. I reported the fraud on 1930 (NCRP Ack #3140326008192) and now seek immediate registration of a Zero FIR under BNSS § 173(1) for offences under BNS § 318(4) (cheating) and IT Act § 66D.",
    },
  },
  {
    id: "sec138_notice",
    title: "Cheque Bounce Notice",
    subtitle: "Mandatory 30-day statutory demand notice",
    statute: "NI Act § 138",
    forumPlaceholder: "Addressed to Drawer via Registered Post AD & Speed Post",
    amountPlaceholder: "Cheque No. 482910 dated 10-02-2026 for ₹3,25,000 (HDFC Bank)",
    sample: {
      applicant_name: "Meera Krishnan (Proprietor, Kaveri Precision Tools)",
      respondent_name: "Vikramaditya Traders Pvt. Ltd., through Managing Director Suresh Nair",
      police_station_or_forum: "Registered Post AD / Speed Post — Jurisdiction: JMFC, Pune",
      incident_date: "2026-03-18",
      amount_or_details: "Cheque No. 482910 dated 15-02-2026 for ₹3,25,000; Bank Return Memo dated 18-03-2026 ('Funds Insufficient')",
      facts:
        "In discharge of a legally enforceable debt for industrial CNC components supplied under Invoice #KPT/2025-26/412, the Respondent issued Account Payee Cheque No. 482910 dated 15 February 2026 for ₹3,25,000 drawn on HDFC Bank, Baner Branch. Upon presentation through my banker SBI Deccan Branch, the cheque was dishonoured and returned unpaid vide Bank Return Memo dated 18 March 2026 with endorsement 'Funds Insufficient'. Demand payment within 15 days of receipt of this statutory notice under NI Act § 138(b), failing which criminal prosecution under § 138 & § 142 will follow.",
    },
  },
  {
    id: "rti_application",
    title: "RTI Application",
    subtitle: "Time-bound 30-day public record request",
    statute: "RTI Act § 6(1)",
    forumPlaceholder: "Public Information Officer (PIO), Municipal Corporation / Ministry",
    amountPlaceholder: "₹10 RTI Fee (Online / IPO No. 54F 882190) — Ward 42 Road Repair",
    sample: {
      applicant_name: "Ananya Chatterjee",
      respondent_name: "Public Information Officer (PIO), Public Works Department (Roads Division)",
      police_station_or_forum: "Office of the PIO, Municipal Corporation, Ward 42, Kolkata",
      incident_date: "2026-03-01",
      amount_or_details: "Tender ID PWD/2025/RD-4209 | ₹10 Statutory RTI Fee Paid Online",
      facts:
        "Seeking certified copies under Section 2(j) and 6(1) of the RTI Act, 2005 regarding road resurfacing work sanctioned under Tender ID PWD/2025/RD-4209 for Sector-B Main Road: (1) Copy of the approved work order, bill of quantities, and contractor name; (2) Dates of inspection and quality-control lab test reports for bitumen thickness; (3) Total amount disbursed to the contractor till date along with copies of measurement book entries and file notings.",
    },
  },
  {
    id: "consumer_ejagriti",
    title: "e-Jagriti Consumer",
    subtitle: "Deficiency of service or unfair trade complaint",
    statute: "CPA 2019 § 35",
    forumPlaceholder: "District Consumer Disputes Redressal Commission (e-Jagriti)",
    amountPlaceholder: "Paid ₹84,999 (Invoice #INV-9921) — Defective Inverter AC & Refused Refund",
    sample: {
      applicant_name: "Arjun Reddy",
      respondent_name: "ApexHome Appliances India Pvt. Ltd. & Authorized Service Centre, Hyderabad",
      police_station_or_forum: "District Consumer Disputes Redressal Commission-I, Hyderabad (e-Jagriti)",
      incident_date: "2026-01-22",
      amount_or_details: "Consideration paid: ₹84,999 (UPI Receipt #602219384) + ₹25,000 compensation",
      facts:
        "On 22 January 2026, I purchased a 2-Ton 5-Star Inverter Split AC from the Opposite Party for ₹84,999 with a 1-year comprehensive warranty and 5-year PCB warranty. Within 18 days, the compressor failed completely. Despite 5 registered service tickets (#SR-4410 to #SR-4489) and a written grievance email dated 25 February 2026, the Opposite Party neither repaired nor replaced the unit, causing severe hardship and deficiency in service under Section 2(11) of the Consumer Protection Act, 2019.",
    },
  },
  {
    id: "default_bail_bnss187",
    title: "Default Bail",
    subtitle: "Indefeasible statutory bail on 60/90-day expiry",
    statute: "BNSS § 187",
    forumPlaceholder: "Court of the Judicial Magistrate First Class (JMFC) / Sessions Judge",
    amountPlaceholder: "FIR No. 118/2026, Remand Date 10-01-2026 — 61 Days Elapsed, No Chargesheet",
    sample: {
      applicant_name: "Sandeep Kumar (in Judicial Custody, Central Jail)",
      respondent_name: "State of Maharashtra (through Investigating Officer, PS Shivajinagar)",
      police_station_or_forum: "Hon'ble Court of Judicial Magistrate First Class, Court Room No. 4",
      incident_date: "2026-01-10",
      amount_or_details: "FIR No. 118/2026 u/s BNS § 316(2) & § 318(4) (Max < 10 yrs -> 60-day statutory period)",
      facts:
        "The Applicant was arrested and first remanded to judicial custody on 10 January 2026 in connection with FIR No. 118/2026 registered for offences punishable with imprisonment of less than 10 years. The mandatory 60-day investigation period under Section 187(3)(ii) of the BNSS, 2023 has expired, and as of today no police report / chargesheet under BNSS § 193 has been filed before this Hon'ble Court. The Applicant hereby exercises his indefeasible statutory right to default bail and is ready and willing to furnish solvent surety and abide by all conditions.",
    },
  },
];

interface ParsedDraftResult {
  draft_type: string;
  title: string;
  statutory_header: string;
  draft_body: string;
  verification_clause: string;
  prayer: string;
  submission_checklist: string[];
  filing_portal_url: string;
  warnings: string[];
  raw: LegalDraftResponse;
}

function normalizeDraftResponse(res: LegalDraftResponse, fallbackTrack: DraftTrackMeta): ParsedDraftResult {
  const rec = res as Record<string, unknown>;
  const draftBody =
    (typeof rec.draft_body === "string" && rec.draft_body) ||
    (typeof res.draft_text === "string" && res.draft_text) ||
    "";
  const checklist = Array.isArray(rec.submission_checklist)
    ? rec.submission_checklist.map(String)
    : Array.isArray(res.filing_checklist)
    ? res.filing_checklist.map(String)
    : [];
  const warnings = Array.isArray(rec.warnings) ? rec.warnings.map(String) : [];

  return {
    draft_type: String(res.draft_type || fallbackTrack.id),
    title: String(res.title || fallbackTrack.title),
    statutory_header: String(rec.statutory_header || `${fallbackTrack.title} (${fallbackTrack.statute})`),
    draft_body: draftBody,
    verification_clause: String(rec.verification_clause || ""),
    prayer: String(rec.prayer || ""),
    submission_checklist: checklist,
    filing_portal_url: String(rec.filing_portal_url || ""),
    warnings,
    raw: res,
  };
}

export function GuidedDrafterPanel() {
  const { language, personaMode, byokKey, userId } = useApp();

  const [selectedTrack, setSelectedTrack] = useState<DraftTrackId>("zero_fir");
  const [applicantName, setApplicantName] = useState("");
  const [respondentName, setRespondentName] = useState("");
  const [forum, setForum] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [amountOrDetails, setAmountOrDetails] = useState("");
  const [facts, setFacts] = useState("");

  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParsedDraftResult | null>(null);

  const activeTrack =
    DRAFT_TRACKS.find((t) => t.id === selectedTrack) ?? DRAFT_TRACKS[0];

  const handleSelectTrack = (trackId: DraftTrackId) => {
    setSelectedTrack(trackId);
    setError(null);
  };

  const handleFillSample = () => {
    const s = activeTrack.sample;
    setApplicantName(s.applicant_name);
    setRespondentName(s.respondent_name);
    setForum(s.police_station_or_forum);
    setIncidentDate(s.incident_date);
    setAmountOrDetails(s.amount_or_details);
    setFacts(s.facts);
    setError(null);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facts.trim()) {
      setError("Please describe the plain-language facts of your matter (or click 'Fill Sample Scenario').");
      return;
    }

    setError(null);
    setIsGenerating(true);
    try {
      const response = await generateLegalDraft(
        {
          draft_type: selectedTrack,
          facts: facts.trim(),
          parties: {
            applicant_name: applicantName.trim(),
            respondent_name: respondentName.trim(),
            police_station_or_forum: forum.trim(),
            incident_date: incidentDate.trim(),
            amount_or_details: amountOrDetails.trim(),
          },
          language,
          persona_mode: personaMode,
        },
        { byokKey, userId }
      );
      setResult(normalizeDraftResponse(response, activeTrack));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate legal draft.");
    } finally {
      setIsGenerating(false);
    }
  };

  const assembleCopyText = (draft: ParsedDraftResult): string => {
    const parts = [
      draft.statutory_header,
      "",
      draft.draft_body,
      draft.prayer ? `\nPRAYER / RELIEF SOUGHT\n${draft.prayer}` : "",
      draft.verification_clause ? `\nVERIFICATION\n${draft.verification_clause}` : "",
    ].filter(Boolean);
    return parts.join("\n").trim();
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(assembleCopyText(result));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not access clipboard. You can select and copy the draft text manually.");
    }
  };

  const handleDownloadPdf = async () => {
    if (!result) return;
    setIsDownloadingPdf(true);
    setError(null);
    try {
      const blob = await downloadDraftPdf(
        {
          title: result.title,
          draft_type: result.draft_type,
          draft_text: result.draft_body,
          language,
          draft: {
            ...result.raw,
            title: result.title,
            statutory_header: result.statutory_header,
            draft_body: result.draft_body,
            verification_clause: result.verification_clause,
            prayer: result.prayer,
            submission_checklist: result.submission_checklist,
            filing_portal_url: result.filing_portal_url,
            warnings: result.warnings,
            language,
          },
        },
        { byokKey, userId }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nyayamitra-${result.draft_type}-draft.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download Bilingual PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="obsidian-panel p-6 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                <FileSignature className="h-3.5 w-3.5" />
                Guided Indian Legal Drafter
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
                {personaMode === "advocate" ? "Advocate Pro Pleading" : "Citizen-Ready Format"} · {language.toUpperCase()}
              </span>
            </div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Draft Court &amp; Statutory Filings in Minutes
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
              Select a statutory track, enter your material facts, and generate a structured Indian legal document with BNS/BNSS/BSA regime precision, verification clause, filing checklist, and Indic-safe PDF export.
            </p>
          </div>
          <button
            type="button"
            onClick={handleFillSample}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
          >
            <Wand2 className="h-4 w-4 text-amber-300" />
            Fill Sample Scenario
          </button>
        </div>
      </div>

      {/* 5 Statutory Track Selector Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {DRAFT_TRACKS.map((track) => {
          const isSelected = track.id === selectedTrack;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => handleSelectTrack(track.id)}
              className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 ${
                isSelected
                  ? "border-amber-500/80 bg-[#070B14] text-white shadow-lg ring-2 ring-amber-500/25"
                  : "border-slate-200/90 bg-white/95 text-slate-900 hover:-translate-y-0.5 hover:border-amber-400/60 hover:shadow-md"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      isSelected
                        ? "border border-amber-400/40 bg-amber-500/20 text-amber-300"
                        : "border border-slate-200 bg-slate-100 text-slate-700 group-hover:border-amber-300 group-hover:bg-amber-50 group-hover:text-amber-800"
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
                <p
                  className={`text-xs leading-relaxed ${
                    isSelected ? "text-slate-300" : "text-slate-500"
                  }`}
                >
                  {track.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Workspace Grid: Form + Rendered Legal Sheet */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Guided Input Form */}
        <form
          onSubmit={handleGenerate}
          className="civic-card space-y-4 p-5 sm:p-6 xl:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Matter Particulars
              </h3>
              <p className="text-xs text-slate-500">
                Active track:{" "}
                <span className="font-mono font-semibold text-amber-700">
                  {activeTrack.statute}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleFillSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Sample
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Applicant / Complainant Name
              </label>
              <input
                type="text"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="e.g., Rohan Deshmukh"
                className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Respondent / Opposite Party
              </label>
              <input
                type="text"
                value={respondentName}
                onChange={(e) => setRespondentName(e.target.value)}
                placeholder="Name / Company / Accused"
                className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Police Station / Court / PIO Forum
            </label>
            <input
              type="text"
              value={forum}
              onChange={(e) => setForum(e.target.value)}
              placeholder={activeTrack.forumPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Incident / Trigger Date
              </label>
              <input
                type="date"
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Amount / Key Reference Details
              </label>
              <input
                type="text"
                value={amountOrDetails}
                onChange={(e) => setAmountOrDetails(e.target.value)}
                placeholder={activeTrack.amountPlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Plain-Language Facts <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={6}
              value={facts}
              onChange={(e) => setFacts(e.target.value)}
              placeholder="Describe what happened in chronological order—dates, amounts, witnesses, prior complaints, and what relief you want. Missing details are safely marked as [PLACEHOLDERS]."
              className="w-full resize-y rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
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
            disabled={isGenerating}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#070B14] px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                Drafting Statutory Document...
              </>
            ) : (
              <>
                <Scale className="h-4 w-4 text-amber-400" />
                Generate {activeTrack.title} Draft
              </>
            )}
          </button>
        </form>

        {/* Rendered Legal Document Sheet */}
        <div className="xl:col-span-7">
          <AnimatePresence mode="wait">
            {result ? (
              <motion.div
                key={result.draft_type + result.title}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="space-y-4"
              >
                {/* Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/95 px-4 py-3 shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className="verified-badge">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Filing-Ready Sheet
                    </span>
                    <span className="mono-chip">{activeTrack.statute}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Draft
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={isDownloadingPdf}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-amber-600/25 transition hover:brightness-110 disabled:opacity-60"
                    >
                      {isDownloadingPdf ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      Download Bilingual PDF
                    </button>
                  </div>
                </div>

                {/* Legal Document Paper Sheet */}
                <div className="rounded-2xl border border-amber-200/70 bg-[#FDFCF9] p-6 shadow-md sm:p-8">
                  <div className="border-b-2 border-[#070B14] pb-4 text-center">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-amber-700">
                      {result.title}
                    </p>
                    <h3 className="mt-1.5 font-display text-lg font-bold leading-snug text-[#070B14] sm:text-xl">
                      {result.statutory_header}
                    </h3>
                  </div>

                  {/* Draft Body */}
                  <div className="mt-5 whitespace-pre-wrap font-sans text-sm leading-7 text-slate-800">
                    {result.draft_body}
                  </div>

                  {/* Prayer for Relief */}
                  {result.prayer && (
                    <div className="mt-6 rounded-xl border border-slate-200/90 bg-white p-4">
                      <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#070B14]">
                        Prayer for Relief
                      </h4>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                        {result.prayer}
                      </p>
                    </div>
                  )}

                  {/* Verification Clause */}
                  {result.verification_clause && (
                    <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
                      <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-700">
                        Verification &amp; Signature Block
                      </h4>
                      <p className="mt-2 whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-700">
                        {result.verification_clause}
                      </p>
                    </div>
                  )}
                </div>

                {/* Submission Checklist + Official Portal */}
                {result.submission_checklist.length > 0 && (
                  <div className="civic-card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-base font-semibold text-slate-900">
                        Numbered Submission Checklist
                      </h4>
                      {result.filing_portal_url && (
                        <a
                          href={result.filing_portal_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                        >
                          Official Filing Portal
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                    <ol className="mt-3 space-y-2.5">
                      {result.submission_checklist.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 text-sm text-slate-700"
                        >
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#070B14] font-mono text-[11px] font-bold text-amber-300">
                            {idx + 1}
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* Procedural Warnings */}
                {result.warnings.length > 0 && (
                  <div className="rounded-2xl border border-amber-300/80 bg-amber-50/90 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
                      <ShieldAlert className="h-4 w-4 text-amber-700" />
                      Procedural Traps &amp; Verification Warnings
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-amber-950">
                      {result.warnings.map((w, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="empty-draft"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex h-full min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#070B14] text-amber-400 shadow-lg">
                  <FileText className="h-7 w-7" />
                </div>
                <h3 className="mt-4 font-display text-xl font-semibold text-slate-900">
                  Your Statutory Legal Sheet Appears Here
                </h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                  Choose any of the 5 Indian legal tracks above, fill in your facts—or click{" "}
                  <span className="font-semibold text-amber-700">Fill Sample Scenario</span>{" "}
                  for an instant 1-click demo—and generate a court-structured draft with Indic PDF export.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
