"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileSearch,
  FileText,
  Loader2,
  PhoneCall,
  Scale,
  ScanLine,
  Shield,
  ShieldCheck,
  Sparkles,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  analyzeFir,
  downloadBilingualPdf,
  FirAnalysisResponse,
} from "@/lib/api";
import { LANGUAGES, LanguageCode } from "@/lib/i18n";
import { TriageGauges } from "@/components/TriageGauges";

const EMERGENCY_HELPLINES = [
  {
    number: "112",
    label: "National Emergency / Police",
    accent: "border-rose-500/30 bg-rose-950/80 text-rose-200 hover:border-rose-400",
    numColor: "text-rose-400",
  },
  {
    number: "1091",
    label: "Women Helpline (24x7)",
    accent: "border-amber-500/30 bg-amber-950/80 text-amber-200 hover:border-amber-400",
    numColor: "text-amber-400",
  },
  {
    number: "1930",
    label: "National Cyber Crime",
    accent: "border-sky-500/30 bg-sky-950/80 text-sky-200 hover:border-sky-400",
    numColor: "text-sky-400",
  },
  {
    number: "15100",
    label: "NALSA Free Legal Aid",
    accent: "border-emerald-500/30 bg-emerald-950/80 text-emerald-200 hover:border-emerald-400",
    numColor: "text-emerald-400",
  },
];

const DEFAULT_JARGON_GLOSSARY: { term: string; meaning: string }[] = [
  {
    term: "Roznamcha",
    meaning:
      "Police Station General Diary (GD) recording daily incidents, complaints, and officer movement entries.",
  },
  {
    term: "Fard / Fard-Bayan",
    meaning:
      "First recorded statement of the complainant or victim on which an FIR is formally registered.",
  },
  {
    term: "Bayan",
    meaning:
      "Formal statement of a witness or accused recorded by the investigating officer under BNSS §180 / CrPC §161.",
  },
  {
    term: "Takmeel",
    meaning:
      "Completion and verification endorsement of a police investigation step, summon service, or case diary entry.",
  },
  {
    term: "Panchnama",
    meaning:
      "On-site inspection or seizure memo witnessed by independent local persons (panchas).",
  },
  {
    term: "Challan / Charge-sheet",
    meaning:
      "Final police investigation report filed before the Magistrate under BNSS §193.",
  },
];

const SAMPLE_FIR_TEXT = `FIRST INFORMATION REPORT (Under Section 173 BNSS / 154 CrPC)
FIR No: 0248/2024 | Police Station: Cyber Crime PS, South-East Delhi
Date of Occurrence: 18/09/2024 | Date of Report: 19/09/2024
Complainant: [REDACTED] (Mob: 9876543210, Aadhaar: 4321-8765-1234)
Sections Cited: Section 318(4) BNS (corresponding to IPC 420) & Section 66D IT Act 2000.
Brief Facts (Fard-Bayan): Complainant received a fraudulent KYC update SMS and link, resulting in unauthorized UPI transfer of ₹68,500. Entry recorded in Roznamcha (GD No. 42A). Investigation handed to SI Verma.`;

function redactPiiText(raw: string): string {
  return raw
    .replace(/\b\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g, "[REDACTED-AADHAAR]")
    .replace(/\b[6-9]\d{9}\b/g, "[REDACTED-PHONE]")
    .replace(/[A-Z]{5}\d{4}[A-Z]/g, "[REDACTED-PAN]")
    .replace(/[\w.-]+@[\w.-]+\.\w+/g, "[REDACTED-EMAIL]");
}

const PIPELINE_STEPS = [
  { id: 1, label: "1. Upload Scan/PDF" },
  { id: 2, label: "2. DPDP Redact & OCR" },
  { id: 3, label: "3. Calibrated Triage & Bilingual PDF" },
];

export default function FirStudioPage() {
  const { t, language, setLanguage, model, byokKey, userId } = useApp();

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState<string>("");
  const [redactPii, setRedactPii] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [analysis, setAnalysis] = useState<FirAnalysisResponse | null>(null);
  const [activeJargon, setActiveJargon] = useState<{
    term: string;
    meaning: string;
  } | null>(DEFAULT_JARGON_GLOSSARY[0]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelectFile = (selected: File | null) => {
    if (!selected) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setZoomLevel(100);
    setErrorMsg("");
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) handleSelectFile(dropped);
  };

  const handleAnalyze = async () => {
    if (!file && !pastedText.trim()) {
      setErrorMsg(
        "Please upload an FIR image/PDF or paste FIR/notice text first."
      );
      return;
    }
    setErrorMsg("");
    setIsAnalyzing(true);
    try {
      const processedText = pastedText.trim()
        ? redactPii
          ? redactPiiText(pastedText.trim())
          : pastedText.trim()
        : undefined;

      const res = await analyzeFir(
        {
          file: file ?? undefined,
          filename: file?.name,
          text: processedText,
          language,
          model,
          redactPii,
        },
        { byokKey, userId }
      );
      setAnalysis(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to analyze FIR document. Ensure the backend FIR service is running."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!analysis) return;
    setIsDownloadingPdf(true);
    setErrorMsg("");
    try {
      const blob = await downloadBilingualPdf(
        {
          analysis,
          language,
          title: analysis.fir_number
            ? `NyayaMitra FIR Action Plan — ${analysis.fir_number}`
            : "NyayaMitra Bilingual FIR Action Plan",
        },
        { byokKey, userId }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `NyayaMitra-FIR-Action-Plan-${language}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not generate bilingual PDF."
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const jargonItems = useMemo(() => {
    const raw =
      analysis?.jargon_glossary ??
      analysis?.jargon_decoder ??
      analysis?.vernacular_jargon ??
      analysis?.jargon;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((item: Record<string, unknown>) => ({
        term: String(item.term ?? item.word ?? "Term"),
        meaning: String(
          item.meaning ?? item.explanation ?? item.definition ?? ""
        ),
      }));
    }
    return DEFAULT_JARGON_GLOSSARY;
  }, [analysis]);

  useEffect(() => {
    setActiveJargon(jargonItems[0] ?? null);
  }, [jargonItems]);

  const regimeBadge = useMemo(() => {
    const rawRegime = String(analysis?.regime ?? "").trim().toUpperCase();
    if (rawRegime === "PRE_JULY_2024" || rawRegime === "LEGACY_PRE_JULY_2024") {
      return {
        label: "Legacy IPC / CrPC Regime (Pre-July 2024)",
        cls: "border-slate-300 bg-slate-100 text-slate-800",
      };
    }
    if (rawRegime === "POST_JULY_2024" || rawRegime === "NEW_POST_JULY_2024") {
      return {
        label: "New BNS / BNSS Regime (Post-July 2024)",
        cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    }

    const dateStr = analysis?.date ?? "";
    if (!dateStr) {
      return {
        label: "Dual-Regime Crosswalk",
        cls: "border-amber-200 bg-amber-50 text-amber-800",
      };
    }
    const isoMatch = dateStr.match(/(\d{4})[-/](\d{2})[-/](\d{2})/);
    const dmyMatch = dateStr.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
    let normalized = "";
    if (isoMatch) normalized = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    else if (dmyMatch)
      normalized = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;

    if (normalized) {
      if (normalized < "2024-07-01") {
        return {
          label: "Legacy IPC / CrPC Regime (Pre-July 2024)",
          cls: "border-slate-300 bg-slate-100 text-slate-800",
        };
      }
      return {
        label: "New BNS / BNSS Regime (Post-July 2024)",
        cls: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    }

    return {
      label: "Dual-Regime Crosswalk",
      cls: "border-amber-200 bg-amber-50 text-amber-800",
    };
  }, [analysis]);

  const activeStep = analysis ? 3 : isAnalyzing ? 2 : file || pastedText.trim() ? 2 : 1;

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Keyframes for laser scan animation */}
      <style jsx>{`
        @keyframes firLaserSweep {
          0% {
            top: 4%;
            opacity: 0.7;
          }
          50% {
            top: 92%;
            opacity: 1;
          }
          100% {
            top: 4%;
            opacity: 0.7;
          }
        }
        .fir-laser-line {
          animation: firLaserSweep 2.1s ease-in-out infinite;
        }
      `}</style>

      {/* Cinematic Evidence Scanner Header */}
      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070B14] text-white shadow-xl">
        <div className="relative px-6 py-6">
          {/* Subtle ambient radial accents */}
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.pages.fir.badge}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  DPDP Act 2023 Privacy Shield
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {t.pages.fir.title}
              </h1>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                {t.pages.fir.subtitle}
              </p>
            </div>

            {analysis && (
              <button
                type="button"
                disabled={isDownloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D97706] via-amber-500 to-[#B45309] px-5 py-3 text-xs font-extrabold tracking-wide text-white shadow-lg shadow-amber-900/30 ring-1 ring-amber-300/40 transition hover:brightness-110 disabled:opacity-60"
              >
                {isDownloadingPdf ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                {t.actions.downloadPdf}
              </button>
            )}
          </div>

          {/* 3-Step Evidence Pipeline Indicator */}
          <div className="relative mt-6 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PIPELINE_STEPS.map((step, idx) => {
              const isDone = activeStep > step.id;
              const isCurrent = activeStep === step.id;
              return (
                <div
                  key={step.id}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition ${
                    isCurrent
                      ? "border-amber-400/50 bg-amber-500/15 text-amber-200 shadow-sm"
                      : isDone
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                      : "border-slate-800 bg-slate-900/60 text-slate-400"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                        isCurrent
                          ? "bg-amber-400 text-[#070B14]"
                          : isDone
                          ? "bg-emerald-500 text-white"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {isDone ? "✓" : step.id}
                    </span>
                    <span>{step.label}</span>
                  </div>
                  {idx < PIPELINE_STEPS.length - 1 && (
                    <ArrowRight
                      className="hidden h-3.5 w-3.5 shrink-0 opacity-50 sm:block"
                      aria-hidden="true"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Control Strip: Prominent DPDP Privacy Shield Toggle Pill + Language */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 bg-[#0B1120] px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={redactPii}
              onClick={() => setRedactPii((prev) => !prev)}
              className={`inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                redactPii
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 shadow-sm shadow-emerald-950/50"
                  : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600"
              }`}
            >
              <ShieldCheck
                className={`h-4 w-4 ${
                  redactPii ? "text-emerald-400" : "text-slate-500"
                }`}
                aria-hidden="true"
              />
              <span>DPDP Privacy Shield</span>
              <span
                className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                  redactPii ? "bg-emerald-500" : "bg-slate-700"
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    redactPii ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </span>
              <span className="font-mono text-[10px] uppercase tracking-wider">
                {redactPii ? "ON" : "OFF"}
              </span>
            </button>
            <span className="text-[11px] text-slate-400">
              Auto-masks Aadhaar, PAN, phone numbers &amp; emails prior to OCR &amp; triage.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-400">
              Report Language:
            </span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              aria-label="FIR report output language"
              className="rounded-lg border border-slate-700 bg-[#070B14] px-3 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel} ({l.label})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Split-Screen Dossier View */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Dark-Bezel Original Document Viewer + Helplines */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070B14] text-white shadow-xl">
            {/* Viewer Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0B1120] px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <ScanLine
                  className="h-4 w-4 shrink-0 text-amber-400"
                  aria-hidden="true"
                />
                <h2 className="truncate text-xs font-bold uppercase tracking-wider text-slate-200">
                  Original Evidence Viewer
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {previewUrl && file?.type.startsWith("image/") && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    <button
                      type="button"
                      onClick={() =>
                        setZoomLevel((z) => Math.max(100, z - 25))
                      }
                      aria-label="Zoom out document"
                      className="p-0.5 hover:text-amber-300"
                    >
                      <ZoomOut className="h-3 w-3" />
                    </button>
                    <span>{zoomLevel}%</span>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomLevel((z) => Math.min(175, z + 25))
                      }
                      aria-label="Zoom in document"
                      className="p-0.5 hover:text-amber-300"
                    >
                      <ZoomIn className="h-3 w-3" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPastedText(SAMPLE_FIR_TEXT);
                    setFile(null);
                    setPreviewUrl(null);
                    setErrorMsg("");
                  }}
                  className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/20"
                >
                  Load Sample FIR
                </button>
              </div>
            </div>

            <div className="space-y-4 p-4">
              {/* Drag-and-Drop Zone + Preview Container with Laser Scan Overlay */}
              <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120]">
                {previewUrl && file ? (
                  <div>
                    <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-3 py-2 font-mono text-[11px]">
                      <span className="truncate text-slate-200">
                        {file.name}{" "}
                        <span className="text-slate-500">
                          ({Math.round(file.size / 1024)} KB)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFile(null);
                          if (previewUrl) URL.revokeObjectURL(previewUrl);
                          setPreviewUrl(null);
                        }}
                        className="ml-2 shrink-0 font-sans font-semibold text-rose-400 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="relative max-h-80 overflow-auto bg-slate-950/70 p-2">
                      {file.type.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewUrl}
                          alt="Uploaded FIR or Legal Notice Preview"
                          style={{
                            width: `${zoomLevel}%`,
                            maxWidth: "none",
                          }}
                          className="mx-auto max-h-72 object-contain transition-all duration-200"
                        />
                      ) : (
                        <iframe
                          src={previewUrl}
                          title="Uploaded PDF Preview"
                          className="h-72 w-full rounded bg-white"
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${
                      isDragging
                        ? "border-amber-400 bg-amber-500/10"
                        : "border-slate-700 bg-slate-900/40 hover:border-amber-400/60 hover:bg-slate-900/80"
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) =>
                        handleSelectFile(e.target.files?.[0] ?? null)
                      }
                    />
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
                      <Upload className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-xs font-bold text-white">
                      Drag &amp; drop FIR Scan, Police Notice, or PDF
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      JPG, PNG, WebP, or multi-page PDF · Hindi, Telugu, Tamil, English
                    </p>
                  </div>
                )}

                {/* Animated Laser Scan Overlay while Analyzing */}
                {isAnalyzing && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#070B14]/75 backdrop-blur-[2px]">
                    <div className="fir-laser-line absolute inset-x-0 h-[3px] bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_18px_4px_rgba(251,191,36,0.75)]" />
                    <div className="relative z-10 flex flex-col items-center rounded-xl border border-amber-400/40 bg-[#070B14]/90 px-4 py-3 text-center shadow-2xl">
                      <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                      <span className="mt-2 font-mono text-[11px] font-bold uppercase tracking-widest text-amber-300">
                        Scanning Evidence &amp; Crosswalk
                      </span>
                      <span className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {redactPii ? "DPDP PII Mask Active · " : ""}
                        gemini-decision-2 Triage
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Paste Text Fallback */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Or Paste FIR / Summons / §35 BNSS Notice Text
                  </label>
                  {pastedText.trim() && (
                    <span className="font-mono text-[10px] text-emerald-400">
                      {pastedText.trim().length} chars
                    </span>
                  )}
                </div>
                <textarea
                  rows={5}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Paste FIR text, police notice u/s 35 BNSS / 41A CrPC, or court summons..."
                  className="mt-1.5 w-full rounded-xl border border-slate-800 bg-[#0B1120] p-3 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/70 px-3 py-2.5 text-xs text-rose-200">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                    aria-hidden="true"
                  />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void handleAnalyze()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D97706] via-amber-500 to-[#D97706] px-4 py-3 text-sm font-extrabold text-[#070B14] shadow-lg shadow-amber-950/40 transition hover:brightness-110 disabled:opacity-60"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Extracting Sections, Crosswalk &amp; Triage…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    {t.actions.analyze} FIR / Notice
                  </>
                )}
              </button>
            </div>
          </div>

          {/* High-Contrast Emergency Helpline Strip */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070B14] p-4 text-white shadow-lg">
            <h3 className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-widest text-slate-300">
              <PhoneCall
                className="h-3.5 w-3.5 text-amber-400"
                aria-hidden="true"
              />
              Emergency &amp; Free Legal Aid Helplines
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {EMERGENCY_HELPLINES.map((h) => (
                <a
                  key={h.number}
                  href={`tel:${h.number}`}
                  className={`rounded-xl border p-3 transition ${h.accent}`}
                >
                  <div
                    className={`font-mono text-xl font-extrabold tracking-tight ${h.numColor}`}
                  >
                    {h.number}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold leading-tight text-slate-200">
                    {h.label}
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Crisp Bento Report Dossier */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
          {!analysis ? (
            <div className="flex min-h-[480px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#070B14] text-amber-400 shadow-md">
                <FileText className="h-8 w-8" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-[#0F172A]">
                Structured Bilingual FIR Dossier Appears Here
              </h2>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
                Upload a photo or PDF of an FIR, police notice, or court summons
                — or click{" "}
                <span className="font-bold text-[#D97706]">
                  Load Sample FIR
                </span>{" "}
                in the evidence viewer — to extract IPC↔BNS crosswalks, decode
                vernacular terms, run calibrated radial triage gauges, and
                download a bilingual PDF action plan.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {[
                  "Dual-Regime IPC↔BNS",
                  "Vernacular Jargon Deck",
                  "gemini-decision-2 Gauges",
                  "Bilingual PDF Export",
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
              {/* Dossier Metadata Header Card */}
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${regimeBadge.cls}`}
                    >
                      <Scale className="h-3 w-3" aria-hidden="true" />
                      {regimeBadge.label}
                    </span>
                    <h2 className="mt-2 text-lg font-bold tracking-tight text-[#0F172A]">
                      {analysis.document_type ||
                        "Structured FIR / Notice Analysis"}
                    </h2>
                  </div>

                  <button
                    type="button"
                    disabled={isDownloadingPdf}
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D97706] via-amber-500 to-[#B45309] px-4 py-2 text-xs font-extrabold text-white shadow-md shadow-amber-900/15 transition hover:brightness-110 disabled:opacity-60"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Download Bilingual PDF
                  </button>
                </div>

                <div className="space-y-4 p-5">
                  {/* Key Metadata Bento Grid */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        FIR / Notice No.
                      </span>
                      <p className="mt-1 font-mono text-sm font-bold text-[#0F172A]">
                        {analysis.fir_number || "Not specified"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Police Station
                      </span>
                      <p className="mt-1 text-sm font-bold text-[#0F172A]">
                        {analysis.police_station || "Not specified"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Date of Offence
                      </span>
                      <p className="mt-1 font-mono text-sm font-bold text-[#0F172A]">
                        {analysis.date || "Not specified"}
                      </p>
                    </div>
                  </div>

                  {analysis.summary && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 text-xs leading-relaxed text-slate-700">
                      {analysis.summary}
                    </div>
                  )}
                </div>
              </section>

              {/* Calibrated Legal Triage Radial Gauges */}
              <TriageGauges analysis={analysis} />

              {/* IPC <-> BNS Crosswalk Table */}
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                    <Scale
                      className="h-4 w-4 text-[#D97706]"
                      aria-hidden="true"
                    />
                    Extracted Sections &amp; IPC ↔ BNS Crosswalk
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                    {analysis.sections?.length ?? 0} Sections
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/70 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Legacy (IPC/CrPC)</th>
                        <th className="px-4 py-3">New (BNS/BNSS)</th>
                        <th className="px-4 py-3">Offence &amp; Punishment</th>
                        <th className="px-4 py-3">Classification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(analysis.sections ?? []).length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-6 text-center text-slate-500"
                          >
                            No explicit statutory section numbers were detected
                            in the document.
                          </td>
                        </tr>
                      ) : (
                        (analysis.sections ?? []).map((sec, idx) => (
                          <tr
                            key={idx}
                            className="transition hover:bg-amber-50/30"
                          >
                            <td className="px-4 py-3.5">
                              <span className="inline-flex rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                                {[sec.old_act, sec.old_section]
                                  .filter(Boolean)
                                  .join(" ") || "—"}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                                {[sec.new_act, sec.new_section]
                                  .filter(Boolean)
                                  .join(" ") || "—"}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-slate-800">
                              <div className="font-semibold">
                                {sec.offence || "Statutory provision"}
                              </div>
                              {sec.punishment && (
                                <div className="mt-0.5 text-[11px] text-slate-500">
                                  Punishment: {sec.punishment}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex flex-col gap-1">
                                {sec.bailable && (
                                  <span
                                    className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ring-1 ${
                                      sec.bailable
                                        .toLowerCase()
                                        .includes("non-bailable")
                                        ? "bg-rose-50 text-rose-800 ring-rose-200"
                                        : "bg-emerald-50 text-emerald-800 ring-emerald-200"
                                    }`}
                                  >
                                    {sec.bailable}
                                  </span>
                                )}
                                {sec.cognizable && (
                                  <span className="inline-flex w-fit rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                    {sec.cognizable}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Interactive Vernacular Jargon Decoder Pill Deck */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                    <BookOpen
                      className="h-4 w-4 text-[#D97706]"
                      aria-hidden="true"
                    />
                    Vernacular Police &amp; Court Jargon Decoder
                  </h3>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Click any term to decode
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {jargonItems.map((item) => {
                    const selected = activeJargon?.term === item.term;
                    return (
                      <button
                        key={item.term}
                        type="button"
                        onClick={() => setActiveJargon(item)}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                          selected
                            ? "border-[#070B14] bg-[#070B14] text-amber-300 shadow-sm"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-300 hover:bg-amber-50"
                        }`}
                      >
                        {item.term}
                      </button>
                    );
                  })}
                </div>
                {activeJargon && (
                  <div className="rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 via-amber-50/60 to-white px-4 py-3.5 text-xs leading-relaxed text-slate-800">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
                      {activeJargon.term}
                    </span>
                    <p className="mt-1 text-slate-700">
                      {activeJargon.meaning}
                    </p>
                  </div>
                )}
              </section>

              {/* Numbered Citizen Rights & Step-by-Step Action Checklist */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                    <ShieldCheck
                      className="h-4 w-4 text-[#059669]"
                      aria-hidden="true"
                    />
                    Constitutional &amp; BNSS Rights
                  </h3>
                  <ul className="mt-3.5 space-y-2.5 text-xs text-slate-700">
                    {(analysis.rights && analysis.rights.length > 0
                      ? analysis.rights
                      : [
                          "Right to receive a free copy of the FIR immediately (BNSS §173(2)).",
                          "Right to be informed of grounds of arrest & consult an advocate (Article 22(1)).",
                          "Right to Notice of Appearance u/s 35(3) BNSS for offences punishable up to 7 years.",
                        ]
                    ).map((right, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-lg border border-emerald-100 bg-emerald-50/40 p-2.5"
                      >
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]"
                          aria-hidden="true"
                        />
                        <span className="leading-relaxed">{right}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                    <Sparkles
                      className="h-4 w-4 text-[#D97706]"
                      aria-hidden="true"
                    />
                    Action Checklist (Next 48 Hours)
                  </h3>
                  <ol className="mt-3.5 space-y-2.5 text-xs text-slate-700">
                    {(analysis.immediate_steps &&
                    analysis.immediate_steps.length > 0
                      ? analysis.immediate_steps
                      : [
                          "Obtain a stamped/certified copy of the FIR and General Diary entry.",
                          "Preserve screenshots, bank statements, and CCTV with a BSA §63 certificate.",
                          "Consult an enrolled criminal advocate or call NALSA (15100) for free legal aid.",
                        ]
                    ).map((step, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5"
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#070B14] font-mono text-[10px] font-bold text-amber-300">
                          {i + 1}
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
