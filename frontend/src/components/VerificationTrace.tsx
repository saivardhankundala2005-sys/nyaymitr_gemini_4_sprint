"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  ShieldCheck,
} from "lucide-react";

export interface VerificationTraceProps {
  isStreaming: boolean;
  verifiedCount: number;
  offenseDate?: string;
  confidenceScore?: number;
  confidenceLabel?: string;
}

const TRACE_STEPS = [
  { id: "parse-date", label: "1. Parsing Offense Date" },
  { id: "match-bare-acts", label: "2. Matching Official Bare Acts" },
  { id: "verify-precedents", label: "3. Verifying SC Precedents" },
  { id: "verified", label: "Verified ✓" },
] as const;

export function VerificationTrace({
  isStreaming,
  verifiedCount,
  offenseDate,
  confidenceScore,
  confidenceLabel,
}: VerificationTraceProps) {
  const [activeStep, setActiveStep] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (!isStreaming) {
      setActiveStep(TRACE_STEPS.length - 1);
      return;
    }

    setIsExpanded(false);
    setActiveStep(0);

    const t1 = window.setTimeout(() => setActiveStep(1), 450);
    const t2 = window.setTimeout(() => setActiveStep(2), 1150);
    const t3 = window.setTimeout(() => setActiveStep(3), 1950);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [isStreaming]);

  const regimeSummary = useMemo(() => {
    if (!offenseDate || offenseDate.trim().length < 10) {
      return "Dual-Regime Auto Crosswalk";
    }
    return offenseDate < "2024-07-01"
      ? `Legacy Regime (${offenseDate} · IPC/CrPC/IEA)`
      : `Modern Regime (${offenseDate} · BNS/BNSS/BSA)`;
  }, [offenseDate]);

  const normalizedScore = useMemo(() => {
    if (typeof confidenceScore !== "number" || Number.isNaN(confidenceScore)) {
      return undefined;
    }
    return confidenceScore <= 1
      ? Math.round(confidenceScore * 100)
      : Math.round(Math.min(100, Math.max(0, confidenceScore)));
  }, [confidenceScore]);

  const collapsedLabel =
    verifiedCount > 0
      ? `Verified against ${verifiedCount} ${verifiedCount === 1 ? "Source" : "Sources"} ✓`
      : "Verified Statutory Grounding ✓";

  return (
    <div className="w-full min-w-0">
      <AnimatePresence mode="wait">
        {isStreaming ? (
          <motion.div
            key="streaming-stepper"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="rounded-xl border border-emerald-500/25 bg-[#070B14] px-3.5 py-2.5 text-[#FAF9F6] shadow-sm"
            role="status"
            aria-live="polite"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {TRACE_STEPS.map((step, index) => {
                const isDone = index < activeStep;
                const isCurrent = index === activeStep;

                return (
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0.45, x: -4 }}
                    animate={{
                      opacity: isDone || isCurrent ? 1 : 0.42,
                      x: 0,
                    }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="flex items-center gap-1.5"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        isDone
                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                          : isCurrent
                            ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                            : "border-white/15 bg-white/[0.04] text-slate-500"
                      }`}
                    >
                      {isDone ? (
                        <Check className="h-2.5 w-2.5" />
                      ) : isCurrent ? (
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      ) : (
                        <span className="h-1 w-1 rounded-full bg-slate-500" />
                      )}
                    </span>

                    <span
                      className={`font-mono text-[11px] tracking-tight ${
                        isDone
                          ? "text-emerald-300"
                          : isCurrent
                            ? "font-semibold text-[#FAF9F6]"
                            : "text-slate-400"
                      }`}
                    >
                      {step.label}
                    </span>

                    {index < TRACE_STEPS.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="ml-1 hidden text-slate-600 sm:inline"
                      >
                        →
                      </span>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="completed-pill"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="inline-flex max-w-full flex-col items-start"
          >
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-expanded={isExpanded}
              className="group inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-50/95 px-3 py-1 text-xs font-semibold text-emerald-800 shadow-sm transition-colors hover:border-emerald-500/60 hover:bg-emerald-100/80"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span className="font-mono tracking-tight">{collapsedLabel}</span>
              {normalizedScore !== undefined && (
                <span className="rounded-full bg-emerald-600/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                  {normalizedScore}%
                </span>
              )}
              <motion.span
                animate={{ rotate: isExpanded ? 180 : 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="flex items-center text-emerald-700"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </motion.span>
            </button>

            <AnimatePresence>
              {isExpanded && (
                <motion.div
                  key="trace-drawer"
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="mt-2 w-full min-w-0 max-w-2xl rounded-xl border border-emerald-500/25 bg-[#070B14] p-3.5 text-[#FAF9F6] shadow-lg sm:min-w-[280px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      Statutory Verification Trace
                    </span>
                    <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      {regimeSummary}
                    </span>
                  </div>

                  <ol className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {TRACE_STEPS.map((step) => (
                      <li
                        key={step.id}
                        className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span className="font-mono text-[11px] text-slate-200">
                          {step.label}
                        </span>
                      </li>
                    ))}
                  </ol>

                  {(normalizedScore !== undefined || confidenceLabel) && (
                    <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-sans text-slate-300">
                          Grounding Confidence
                        </span>
                        <span className="font-mono font-semibold text-amber-300">
                          {confidenceLabel ? `${confidenceLabel}` : "Verified"}
                          {normalizedScore !== undefined
                            ? ` · ${normalizedScore}%`
                            : ""}
                        </span>
                      </div>
                      {normalizedScore !== undefined && (
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: normalizedScore / 100 }}
                            transition={{ duration: 0.45, ease: "easeOut" }}
                            style={{ transformOrigin: "0% 50%" }}
                            className="h-full w-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
