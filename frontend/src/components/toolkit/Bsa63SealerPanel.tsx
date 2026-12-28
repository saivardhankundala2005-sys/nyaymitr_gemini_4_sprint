"use client";

import React, { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileCheck2,
  Fingerprint,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  buildBsa63Certificate,
  downloadBsa63Pdf,
  type Bsa63CertificateResponse,
} from "@/lib/api";

const SOURCE_PLATFORMS = [
  "WhatsApp",
  "UPI / Bank App",
  "Email",
  "CCTV / Call Recording",
] as const;

type SourcePlatform = (typeof SOURCE_PLATFORMS)[number];

interface LocalFileSeal {
  file: File;
  sha256: string;
  computedAtUtc: string;
  sizeBytes: number;
}

interface ParsedBsa63Result {
  statutory_authority: string;
  file_name: string;
  file_size_bytes: number;
  mime_type: string;
  sha256: string;
  client_sha256: string | null;
  hash_match: boolean | null;
  sealed_at_utc: string;
  custodian_name: string;
  device_description: string;
  evidence_description: string;
  source_platform: string;
  extracted_facts: string;
  sender_receiver: string;
  detected_timestamps: string;
  amount_detected: string;
  is_cropped_screenshot: boolean;
  admissibility_warnings: string[];
  part_a_declaration: string;
  part_b_technical_note: string;
  raw: Bsa63CertificateResponse;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await window.crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeBsa63Response(res: Bsa63CertificateResponse): ParsedBsa63Result {
  const rec = res as Record<string, unknown>;
  return {
    statutory_authority: String(
      rec.statutory_authority ||
        res.statutory_basis ||
        "Bharatiya Sakshya Adhiniyam (BSA), 2023 — Section 63(4) & Schedule"
    ),
    file_name: String(rec.file_name || res.filename || "electronic-evidence"),
    file_size_bytes: Number(rec.file_size_bytes ?? res.file_size_bytes ?? 0),
    mime_type: String(rec.mime_type || "application/octet-stream"),
    sha256: String(rec.sha256 || res.sha256_hash || ""),
    client_sha256:
      typeof rec.client_sha256 === "string" ? rec.client_sha256 : null,
    hash_match: typeof rec.hash_match === "boolean" ? rec.hash_match : null,
    sealed_at_utc: String(
      rec.sealed_at_utc || res.timestamp_utc || new Date().toISOString()
    ),
    custodian_name: String(rec.custodian_name || ""),
    device_description: String(rec.device_description || ""),
    evidence_description: String(rec.evidence_description || ""),
    source_platform: String(rec.source_platform || ""),
    extracted_facts: String(rec.extracted_facts || ""),
    sender_receiver: String(rec.sender_receiver || "Not detected"),
    detected_timestamps: String(rec.detected_timestamps || "Not detected"),
    amount_detected: String(rec.amount_detected || "None detected"),
    is_cropped_screenshot: Boolean(rec.is_cropped_screenshot),
    admissibility_warnings: Array.isArray(rec.admissibility_warnings)
      ? rec.admissibility_warnings.map(String)
      : [],
    part_a_declaration: String(rec.part_a_declaration || ""),
    part_b_technical_note: String(rec.part_b_technical_note || ""),
    raw: res,
  };
}

export function Bsa63SealerPanel() {
  const { language, byokKey, userId } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isHashing, setIsHashing] = useState(false);
  const [localSeal, setLocalSeal] = useState<LocalFileSeal | null>(null);

  const [custodianName, setCustodianName] = useState("");
  const [deviceDescription, setDeviceDescription] = useState("");
  const [sourcePlatform, setSourcePlatform] =
    useState<SourcePlatform>("WhatsApp");
  const [evidenceDescription, setEvidenceDescription] = useState("");

  const [isSealing, setIsSealing] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParsedBsa63Result | null>(null);

  const processSelectedFile = async (file: File) => {
    setError(null);
    setIsHashing(true);
    try {
      const sha256 = await computeFileSha256(file);
      setLocalSeal({
        file,
        sha256,
        computedAtUtc: new Date().toISOString(),
        sizeBytes: file.size,
      });
    } catch {
      setError(
        "Browser Web Crypto SHA-256 hashing failed. Ensure you are running on localhost or HTTPS."
      );
    } finally {
      setIsHashing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleClearFile = () => {
    setLocalSeal(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSealEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localSeal && !evidenceDescription.trim()) {
      setError(
        "Please upload an electronic evidence file (or describe the evidence record) before sealing."
      );
      return;
    }

    setError(null);
    setIsSealing(true);
    try {
      const formData = new FormData();
      if (localSeal) {
        formData.append("file", localSeal.file, localSeal.file.name);
        formData.append("client_sha256", localSeal.sha256);
      }
      formData.append("custodian_name", custodianName.trim());
      formData.append("device_description", deviceDescription.trim());
      formData.append("source_platform", sourcePlatform);
      formData.append("evidence_description", evidenceDescription.trim());
      formData.append("language", language);

      const response = await buildBsa63Certificate(formData, {
        byokKey,
        userId,
      });
      setResult(normalizeBsa63Response(response));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to seal BSA § 63(4) certificate."
      );
    } finally {
      setIsSealing(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!result) return;
    setIsDownloadingPdf(true);
    setError(null);
    try {
      const blob = await downloadBsa63Pdf(
        {
          certificate: result.raw,
          sha256_hash: result.sha256,
          filename: result.file_name,
          declarant_name: result.custodian_name,
          device_description: result.device_description,
          language,
        },
        { byokKey, userId }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nyayamitra-bsa63-certificate.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to download BSA § 63(4) Certificate PDF."
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Obsidian Header */}
      <div className="obsidian-panel p-6 sm:p-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                <Fingerprint className="h-3.5 w-3.5" />
                BSA § 63(4) Evidence Sealer
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] text-amber-300">
                Client + Server SHA-256 Verification
              </span>
            </div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Cryptographically Seal Digital Evidence for Indian Courts
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
              Drop a WhatsApp screenshot/export, UPI receipt PDF, email, or audio recording. We compute a real browser-side SHA-256 digest instantly, verify it server-side, inspect admissibility risks, and generate the mandatory BSA 2023 Schedule Certificate (Part A &amp; Part B).
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Drag-and-Drop + Custodian Metadata Form */}
        <form
          onSubmit={handleSealEvidence}
          className="civic-card space-y-4 p-5 sm:p-6 xl:col-span-5"
        >
          {/* Dropzone */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Electronic Record File (Screenshot, PDF, Export, Audio, Text)
            </label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition-all ${
                isDragging
                  ? "border-amber-500 bg-amber-50/70"
                  : localSeal
                  ? "border-emerald-400/80 bg-emerald-50/40"
                  : "border-slate-300 bg-[#FAF9F6] hover:border-amber-400 hover:bg-amber-50/30"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileChange}
                accept="image/*,application/pdf,audio/*,text/*,.txt,.csv,.json,.eml,.log"
                className="hidden"
              />
              {isHashing ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Loader2 className="h-7 w-7 animate-spin text-amber-600" />
                  <p className="font-mono text-xs font-semibold text-slate-700">
                    Computing Web Crypto SHA-256 Digest...
                  </p>
                </div>
              ) : localSeal ? (
                <div className="space-y-2 text-left">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="h-5 w-5 shrink-0 text-emerald-600" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {localSeal.file.name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {formatBytes(localSeal.sizeBytes)} ·{" "}
                          {localSeal.file.type || "binary"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClearFile();
                      }}
                      className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                      aria-label="Remove file"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Client-Side Cryptographic Seal Badge */}
                  <div className="rounded-xl border border-emerald-500/30 bg-[#070B14] p-3 text-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Client-Side Cryptographic Seal
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {formatBytes(localSeal.sizeBytes)}
                      </span>
                    </div>
                    <p className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-amber-300">
                      SHA-256: {localSeal.sha256}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-slate-400">
                      UTC: {localSeal.computedAtUtc}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-2">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#070B14] text-amber-400">
                    <UploadCloud className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    Drop electronic evidence here or click to browse
                  </p>
                  <p className="text-xs text-slate-500">
                    WhatsApp screenshot/export, UPI PDF receipt, email, audio, or text
                  </p>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Custodian Name (Part A Signatory)
            </label>
            <input
              type="text"
              value={custodianName}
              onChange={(e) => setCustodianName(e.target.value)}
              placeholder="e.g., Priya Sharma"
              className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Device Description (Make, Model, OS)
            </label>
            <input
              type="text"
              value={deviceDescription}
              onChange={(e) => setDeviceDescription(e.target.value)}
              placeholder='e.g., "Samsung Galaxy S23, Android 15"'
              className="w-full rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Source Platform
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SOURCE_PLATFORMS.map((platform) => {
                const active = sourcePlatform === platform;
                return (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => setSourcePlatform(platform)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? "border-amber-500 bg-[#070B14] text-amber-300 shadow-sm"
                        : "border-slate-200 bg-[#FAF9F6] text-slate-700 hover:border-slate-300 hover:bg-white"
                    }`}
                  >
                    {platform}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Evidence Description
            </label>
            <textarea
              rows={3}
              value={evidenceDescription}
              onChange={(e) => setEvidenceDescription(e.target.value)}
              placeholder="e.g., WhatsApp chat thread showing admission of ₹2,50,000 loan repayment promise on 12 March 2026"
              className="w-full resize-y rounded-xl border border-slate-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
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
            disabled={isSealing || isHashing}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#070B14] px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSealing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                Verifying Hash &amp; Generating Schedule...
              </>
            ) : (
              <>
                <Fingerprint className="h-4 w-4 text-emerald-400" />
                Seal Evidence &amp; Build BSA § 63(4) Certificate
              </>
            )}
          </button>
        </form>

        {/* Right: Server-Verified Certificate & Extraction */}
        <div className="xl:col-span-7">
          <AnimatePresence mode="wait">
            {result ? (
              <motion.div
                key={result.sha256 + result.sealed_at_utc}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="space-y-4"
              >
                {/* Server-Verified Hash Status + Download PDF */}
                <div className="obsidian-panel p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {result.hash_match === true ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            SHA-256 VERIFIED MATCH (CLIENT = SERVER)
                          </span>
                        ) : result.hash_match === false ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-500/20 px-3 py-0.5 font-mono text-xs font-semibold text-rose-300">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            SHA-256 HASH MISMATCH
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-0.5 font-mono text-xs font-semibold text-amber-300">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            SERVER SHA-256 SEALED
                          </span>
                        )}
                      </div>
                      <p className="break-all font-mono text-xs text-amber-300">
                        {result.sha256}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {result.file_name} · {formatBytes(result.file_size_bytes)} · Sealed{" "}
                        {result.sealed_at_utc}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={isDownloadingPdf}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-amber-600/25 transition hover:brightness-110 disabled:opacity-60"
                    >
                      {isDownloadingPdf ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      Download BSA § 63(4) Certificate PDF
                    </button>
                  </div>
                </div>

                {/* Cropped Screenshot Admissibility Warning */}
                {result.is_cropped_screenshot && (
                  <div className="flex items-start gap-3 rounded-2xl border-2 border-rose-400/80 bg-rose-50 p-4 shadow-sm">
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                    <div>
                      <h4 className="font-display text-sm font-bold text-rose-900">
                        Cropped Screenshot Admissibility Warning
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-rose-800">
                        This image appears to be a cropped screenshot missing full header metadata (phone number, URL bar, or system status bar). Opposing counsel may challenge authenticity under BSA § 63. Preserve the original device and capture a full uncropped export or native chat backup.
                      </p>
                    </div>
                  </div>
                )}

                {/* Extracted Evidentiary Facts */}
                <div className="civic-card p-5">
                  <h4 className="font-display text-base font-semibold text-slate-900">
                    Extracted Evidentiary Facts
                  </h4>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">
                    {result.extracted_facts}
                  </p>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200/80 bg-[#FAF9F6] p-3">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Sender / Receiver
                      </p>
                      <p className="mt-1 text-xs font-semibold text-slate-900">
                        {result.sender_receiver}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/80 bg-[#FAF9F6] p-3">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Detected Timestamps
                      </p>
                      <p className="mt-1 font-mono text-xs font-semibold text-slate-900">
                        {result.detected_timestamps}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/80 bg-[#FAF9F6] p-3">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Amount Detected
                      </p>
                      <p className="mt-1 font-mono text-xs font-semibold text-emerald-700">
                        {result.amount_detected}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Schedule Part A & Part B Court-Ready Cards */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-emerald-200/90 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <span className="verified-badge">
                        Schedule — Part A
                      </span>
                      <span className="font-mono text-[10px] uppercase text-slate-500">
                        Custodian Declaration
                      </span>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-slate-700">
                      {result.part_a_declaration}
                    </p>
                    <p className="mt-4 border-t border-dashed border-slate-200 pt-2.5 font-mono text-[11px] text-slate-500">
                      Signatory: {result.custodian_name || "[CUSTODIAN NAME]"}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-amber-200/90 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <span className="saffron-badge">
                        <Cpu className="h-3 w-3" />
                        Schedule — Part B
                      </span>
                      <span className="font-mono text-[10px] uppercase text-slate-500">
                        Technical Validation
                      </span>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-slate-700">
                      {result.part_b_technical_note}
                    </p>
                    <p className="mt-4 border-t border-dashed border-slate-200 pt-2.5 font-mono text-[11px] text-slate-500">
                      Counter-signature required by IT / Forensics Expert
                    </p>
                  </div>
                </div>

                {/* Admissibility Warnings */}
                {result.admissibility_warnings.length > 0 && (
                  <div className="rounded-2xl border border-amber-300/80 bg-amber-50/90 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                      Chain-of-Custody &amp; Admissibility Checklist
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-amber-950">
                      {result.admissibility_warnings.map((w, idx) => (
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
                key="empty-bsa63"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex h-full min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#070B14] text-emerald-400 shadow-lg">
                  <Fingerprint className="h-7 w-7" />
                </div>
                <h3 className="mt-4 font-display text-xl font-semibold text-slate-900">
                  BSA § 63(4) Schedule Certificate Preview
                </h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                  Drop an electronic evidence file on the left to compute an immediate client-side SHA-256 fingerprint, then seal it to generate court-ready Part A &amp; Part B Schedule declarations and PDF.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
