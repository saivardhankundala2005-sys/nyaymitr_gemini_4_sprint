"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  Clock,
  Lock,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

export interface RegimeTimeMachineProps {
  offenseDate: string;
  onOffenseDateChange: (value: string) => void;
  onInjectCrosswalk?: (snippet: string) => void;
  compact?: boolean;
}

const STATUTORY_CUTOFF = "2024-07-01";

interface CrosswalkPair {
  id: string;
  legacyCode: string;
  legacyAct: string;
  modernCode: string;
  modernAct: string;
  topic: string;
  query: string;
}

const CROSSWALK_PAIRS: CrosswalkPair[] = [
  {
    id: "ipc420-bns318",
    legacyCode: "IPC 420",
    legacyAct: "Indian Penal Code, 1860",
    modernCode: "BNS 318",
    modernAct: "Bharatiya Nyaya Sanhita, 2023",
    topic: "Cheating & Dishonest Inducement",
    query:
      "Compare IPC Section 420 with BNS Section 318(4): key statutory differences, ingredients of cheating, punishment, and transitional applicability around July 1, 2024.",
  },
  {
    id: "crpc154-bnss173",
    legacyCode: "CrPC 154",
    legacyAct: "Code of Criminal Procedure, 1973",
    modernCode: "BNSS 173",
    modernAct: "Bharatiya Nagarik Suraksha Sanhita, 2023",
    topic: "Zero FIR & Electronic FIR",
    query:
      "Explain the transition from CrPC Section 154 to BNSS Section 173 for Zero FIR, e-FIR registration, 3-day signature window, and mandatory preliminary inquiry.",
  },
  {
    id: "ipc302-bns103",
    legacyCode: "IPC 302",
    legacyAct: "Indian Penal Code, 1860",
    modernCode: "BNS 103",
    modernAct: "Bharatiya Nyaya Sanhita, 2023",
    topic: "Punishment for Murder",
    query:
      "Compare IPC Section 302 with BNS Section 103(1) and 103(2), including the newly codified mob lynching provision and sentencing framework.",
  },
  {
    id: "iea65b-bsa63",
    legacyCode: "IEA 65B",
    legacyAct: "Indian Evidence Act, 1872",
    modernCode: "BSA 63",
    modernAct: "Bharatiya Sakshya Adhiniyam, 2023",
    topic: "Electronic Evidence Certificate",
    query:
      "Compare IEA Section 65B with BSA Section 63 for admissibility of WhatsApp chats, call logs, and digital records, including the Schedule certificate and expert sign-off.",
  },
];

type RegimeState = "unset" | "legacy" | "modern";

export function RegimeTimeMachine({
  offenseDate,
  onOffenseDateChange,
  onInjectCrosswalk,
  compact = false,
}: RegimeTimeMachineProps) {
  const [selectedPairIndex, setSelectedPairIndex] = useState(0);
  const [isFlippedToModern, setIsFlippedToModern] = useState(true);

  const regime: RegimeState = useMemo(() => {
    if (!offenseDate || offenseDate.trim().length < 10) return "unset";
    return offenseDate < STATUTORY_CUTOFF ? "legacy" : "modern";
  }, [offenseDate]);

  useEffect(() => {
    if (regime === "legacy") {
      setIsFlippedToModern(false);
    } else if (regime === "modern") {
      setIsFlippedToModern(true);
    }
  }, [regime]);

  const activePair = CROSSWALK_PAIRS[selectedPairIndex];

  const handleAskCrosswalk = () => {
    if (!onInjectCrosswalk) return;
    const regimeSuffix =
      regime === "legacy"
        ? ` (Offense Date: ${offenseDate} — Legacy IPC/CrPC/IEA Regime)`
        : regime === "modern"
          ? ` (Offense Date: ${offenseDate} — Modern BNS/BNSS/BSA Regime)`
          : "";
    onInjectCrosswalk(`${activePair.query}${regimeSuffix}`);
  };

  const containerStyle =
    regime === "legacy"
      ? "border-amber-500/45 ring-1 ring-amber-500/20 shadow-[0_0_32px_-12px_rgba(245,158,11,0.35)]"
      : regime === "modern"
        ? "border-emerald-500/45 ring-1 ring-emerald-500/20 shadow-[0_0_32px_-12px_rgba(16,185,129,0.35)]"
        : "border-white/10 ring-1 ring-amber-500/10 shadow-[0_12px_32px_-16px_rgba(7,11,20,0.75)]";

  return (
    <div
      className={`relative w-full min-w-0 overflow-hidden rounded-2xl border bg-[#070B14] text-[#FAF9F6] transition-colors duration-300 ${containerStyle} ${
        compact ? "p-3" : "px-4 py-3.5 sm:px-5"
      }`}
    >
      {/* Ambient GPU-only glow overlay */}
      <AnimatePresence mode="wait">
        <motion.div
          key={regime}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              regime === "legacy"
                ? "radial-gradient(ellipse 55% 90% at 12% 0%, rgba(217,119,6,0.22) 0%, transparent 70%), radial-gradient(ellipse 40% 70% at 92% 100%, rgba(245,158,11,0.12) 0%, transparent 70%)"
                : regime === "modern"
                  ? "radial-gradient(ellipse 55% 90% at 12% 0%, rgba(5,150,105,0.22) 0%, transparent 70%), radial-gradient(ellipse 40% 70% at 92% 100%, rgba(16,185,129,0.14) 0%, transparent 70%)"
                  : "radial-gradient(ellipse 55% 90% at 12% 0%, rgba(217,119,6,0.11) 0%, transparent 70%), radial-gradient(ellipse 40% 70% at 92% 100%, rgba(16,185,129,0.08) 0%, transparent 70%)",
          }}
        />
      </AnimatePresence>

      <div
        className={`relative z-10 flex w-full min-w-0 flex-col overflow-hidden ${
          compact
            ? "gap-2.5"
            : "gap-3 xl:flex-row xl:items-center xl:justify-between"
        }`}
      >
        {/* Left: Statutory Regime Lock Bar */}
        <div
          className={`flex min-w-0 ${
            compact
              ? "w-full flex-col gap-2"
              : "flex-wrap items-center gap-2.5 sm:gap-3"
          }`}
        >
          {/* Status Indicator */}
          <AnimatePresence mode="wait">
            <motion.div
              key={regime}
              initial={{ opacity: 0, scale: 0.96, y: -2 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 2 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className={`inline-flex max-w-full items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold tracking-tight ${
                regime === "legacy"
                  ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                  : regime === "modern"
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                    : "border-amber-500/25 bg-white/[0.04] text-[#FAF9F6]/90"
              }`}
            >
              {regime === "legacy" ? (
                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              ) : regime === "modern" ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              )}
              <span className="truncate font-mono text-[11px] sm:text-xs">
                {regime === "legacy"
                  ? "IPC / CrPC / IEA Locked"
                  : regime === "modern"
                    ? "BNS / BNSS / BSA Locked"
                    : "Set Offense Date"}
              </span>
            </motion.div>
          </AnimatePresence>

          {/* Date Picker Input */}
          <div
            className={`flex min-w-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-2.5 py-1.5 transition-colors focus-within:border-amber-400/60 ${
              compact ? "w-full" : ""
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <label htmlFor="nyayamitra-offense-date" className="sr-only">
              Offense Date (Statutory Cutoff July 1, 2024)
            </label>
            <input
              id="nyayamitra-offense-date"
              type="date"
              value={offenseDate}
              onChange={(e) => onOffenseDateChange(e.target.value)}
              className="min-w-0 flex-1 bg-transparent font-mono text-xs text-[#FAF9F6] outline-none [color-scheme:dark]"
            />
            {offenseDate && (
              <button
                type="button"
                onClick={() => onOffenseDateChange("")}
                title="Clear offense date"
                aria-label="Clear offense date"
                className="shrink-0 rounded-md p-0.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* 1-Click Cutoff Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOffenseDateChange("2024-03-14")}
              className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                compact ? "flex-1 text-center" : ""
              } ${
                regime === "legacy"
                  ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-amber-400/40 hover:bg-amber-500/10 hover:text-amber-200"
              }`}
            >
              Pre-Jul 2024
            </button>
            <button
              type="button"
              onClick={() => onOffenseDateChange("2025-02-10")}
              className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                compact ? "flex-1 text-center" : ""
              } ${
                regime === "modern"
                  ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-200"
              }`}
            >
              Post-Jul 2024
            </button>
          </div>
        </div>

        {/* Right: 3D Flip-Pill Crosswalk Control */}
        <div
          className={`flex min-w-0 ${
            compact
              ? "w-full flex-col gap-2"
              : "flex-wrap items-center gap-2"
          }`}
        >
          {/* Pair Selector Mini-Pills */}
          <div
            className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1"
            role="tablist"
            aria-label="Statutory Crosswalk Pairs"
          >
            {CROSSWALK_PAIRS.map((pair, idx) => {
              const isSelected = idx === selectedPairIndex;
              return (
                <button
                  key={pair.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedPairIndex(idx)}
                  className={`rounded-lg px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
                    compact ? "flex-1 text-center" : ""
                  } ${
                    isSelected
                      ? "bg-white/15 text-[#FAF9F6]"
                      : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
                  }`}
                >
                  {pair.legacyCode.split(" ")[1]}
                </button>
              );
            })}
          </div>

          <div
            className={`flex min-w-0 flex-wrap items-center gap-2 ${
              compact ? "w-full" : ""
            }`}
          >
            {/* 3D Perspective Flip-Pill */}
            <div
              className={`relative min-w-0 ${compact ? "flex-1" : ""}`}
              style={{ perspective: "800px" }}
            >
              <motion.button
                type="button"
                onClick={() => setIsFlippedToModern((prev) => !prev)}
                animate={{ rotateX: isFlippedToModern ? 180 : 0 }}
                transition={{
                  type: "spring",
                  stiffness: 320,
                  damping: 24,
                  mass: 0.75,
                }}
                style={{ transformStyle: "preserve-3d" }}
                title={`Flip ${activePair.legacyCode} ⇄ ${activePair.modernCode} (${activePair.topic})`}
                aria-label={`Flip statutory crosswalk pill between ${activePair.legacyCode} and ${activePair.modernCode}`}
                className={`relative block h-9 cursor-pointer select-none rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                  compact ? "w-full min-w-[155px]" : "min-w-[206px]"
                }`}
              >
                {/* Front Face: Legacy Focus (IPC / CrPC / IEA) */}
                <span
                  style={{ backfaceVisibility: "hidden" }}
                  className="absolute inset-0 flex items-center justify-between gap-1.5 rounded-xl border border-amber-400/40 bg-gradient-to-r from-amber-500/20 via-[#0E1525] to-white/[0.05] px-2.5 font-mono text-[11px] shadow-inner sm:text-xs"
                >
                  <span className="flex items-center gap-1 truncate font-semibold text-amber-300">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    {activePair.legacyCode}
                  </span>
                  <ArrowLeftRight className="h-3 w-3 shrink-0 text-slate-400" />
                  <span className="truncate text-[10.5px] font-medium text-slate-400">
                    {activePair.modernCode}
                  </span>
                </span>

                {/* Back Face: Modern Focus (BNS / BNSS / BSA) */}
                <span
                  style={{
                    backfaceVisibility: "hidden",
                    transform: "rotateX(180deg)",
                  }}
                  className="absolute inset-0 flex items-center justify-between gap-1.5 rounded-xl border border-emerald-400/40 bg-gradient-to-r from-white/[0.05] via-[#0E1525] to-emerald-500/20 px-2.5 font-mono text-[11px] shadow-inner sm:text-xs"
                >
                  <span className="truncate text-[10.5px] font-medium text-slate-400">
                    {activePair.legacyCode}
                  </span>
                  <ArrowLeftRight className="h-3 w-3 shrink-0 text-emerald-400/80" />
                  <span className="flex items-center gap-1 truncate font-semibold text-emerald-300">
                    {activePair.modernCode}
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  </span>
                </span>
              </motion.button>
            </div>

            {/* Quick Ask Crosswalk Button */}
            {onInjectCrosswalk && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleAskCrosswalk}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-amber-400/35 bg-gradient-to-r from-amber-500/20 to-emerald-500/15 px-2.5 text-xs font-semibold text-[#FAF9F6] transition-colors hover:border-amber-300/60 hover:from-amber-500/30 hover:to-emerald-500/25"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>Ask</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-emerald-300" />
              </motion.button>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Cutoff Footnote (hidden in compact mode) */}
      {!compact && (
        <div className="relative z-10 mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2 text-[11px] text-slate-400">
          <span className="font-sans">
            Cutoff Anchor:{" "}
            <span className="font-mono text-slate-200">01 Jul 2024</span> ·{" "}
            <span className="text-amber-300/90">IPC/CrPC/IEA</span>{" "}
            <span className="text-slate-500">⇄</span>{" "}
            <span className="text-emerald-300/90">BNS/BNSS/BSA</span>
          </span>
          <span className="font-mono text-[11px] text-slate-300">
            {activePair.topic}
          </span>
        </div>
      )}
    </div>
  );
}
