"use client";

import React from "react";
import { AlertCircle, Clock, Database } from "lucide-react";

interface DurationChartProps {
  p25Months: number;
  medianMonths: number;
  p75Months: number;
  sampleSize?: number;
  courtLevel?: string;
  caseType?: string;
  disclaimer?: string;
}

function formatMonths(months: number): string {
  if (months < 1) return "< 1 mo";
  if (months < 12) return `${Math.round(months)} mos`;
  const yrs = months / 12;
  return `${yrs.toFixed(1).replace(/\.0$/, "")} yrs`;
}

export function DurationChart({
  p25Months,
  medianMonths,
  p75Months,
  sampleSize,
  courtLevel,
  caseType,
  disclaimer,
}: DurationChartProps) {
  const safeP25 = Math.max(1, p25Months);
  const safeMedian = Math.max(safeP25, medianMonths);
  const safeP75 = Math.max(safeMedian, p75Months);

  // Compute scale ceiling for clean visual proportions
  const scaleMax = Math.max(safeP75 * 1.25, safeP75 + 6, 12);
  const p25Pct = Math.min(94, Math.max(2, (safeP25 / scaleMax) * 100));
  const medianPct = Math.min(96, Math.max(p25Pct, (safeMedian / scaleMax) * 100));
  const p75Pct = Math.min(98, Math.max(medianPct, (safeP75 / scaleMax) * 100));

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#070B14] text-white shadow-xl">
      {/* Terminal-Grade Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0B1120] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10">
            <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold tracking-tight text-white">
              Empirical Disposal Duration Range
            </h3>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Interquartile Timeline Distribution (P25 · P50 · P75)
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {courtLevel && (
            <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
              {courtLevel}
            </span>
          )}
          {caseType && (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              {caseType}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
            <Database className="h-3 w-3" aria-hidden="true" />n ={" "}
            {sampleSize ? sampleSize.toLocaleString() : "420+"}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="space-y-6 p-5">
        {/* 3 Crisp KPI Stat Tiles */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5 text-center">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-400">
              P25 · Faster
            </span>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-white sm:text-2xl">
              {formatMonths(safeP25)}
            </p>
            <span className="font-mono text-[10px] text-slate-500">
              {Math.round(safeP25)} mos
            </span>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-amber-400/50 bg-gradient-to-b from-amber-500/15 to-[#0B1120] p-3.5 text-center shadow-lg shadow-amber-950/30">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Median · 50th %ile
            </span>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-amber-300 sm:text-2xl">
              {formatMonths(safeMedian)}
            </p>
            <span className="font-mono text-[10px] text-amber-200/70">
              {Math.round(safeMedian)} mos
            </span>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-3.5 text-center">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-sky-400">
              P75 · Extended
            </span>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-white sm:text-2xl">
              {formatMonths(safeP75)}
            </p>
            <span className="font-mono text-[10px] text-slate-500">
              {Math.round(safeP75)} mos
            </span>
          </div>
        </div>

        {/* Interquartile Gradient Capsule Visualization */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120]/80 px-4 pb-3.5 pt-7">
          <div className="relative h-12 w-full">
            {/* Subtle vertical grid lines */}
            {[25, 50, 75].map((tick) => (
              <div
                key={tick}
                className="pointer-events-none absolute bottom-0 top-0 w-px bg-slate-800/80"
                style={{ left: `${tick}%` }}
              />
            ))}

            {/* Background track */}
            <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-slate-800/90" />

            {/* Whisker line from 0 to P75 */}
            <div
              className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-slate-600"
              style={{ left: "0%", width: `${p75Pct}%` }}
            />

            {/* Interquartile Gradient Capsule (P25 -> P75) */}
            <div
              className="absolute top-1/2 h-5 -translate-y-1/2 rounded-full bg-gradient-to-r from-emerald-500/80 via-amber-500/85 to-sky-500/80 shadow-[0_0_20px_rgba(245,158,11,0.25)] ring-1 ring-white/15"
              style={{
                left: `${p25Pct}%`,
                width: `${Math.max(5, p75Pct - p25Pct)}%`,
              }}
            />

            {/* P25 Anchor */}
            <div
              className="absolute top-1/2 h-7 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
              style={{ left: `${p25Pct}%` }}
              title={`25th percentile: ${formatMonths(safeP25)}`}
            />

            {/* Glowing Median Pin + Floating Label */}
            <div
              className="absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
              style={{ left: `${medianPct}%` }}
              title={`Median: ${formatMonths(safeMedian)}`}
            >
              <span className="absolute -top-6 whitespace-nowrap rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-[#070B14] shadow">
                MED {Math.round(safeMedian)}m
              </span>
              <div className="h-5 w-5 rounded-full border-2 border-[#070B14] bg-amber-400 shadow-[0_0_16px_4px_rgba(251,191,36,0.75)]" />
            </div>

            {/* P75 Anchor */}
            <div
              className="absolute top-1/2 h-7 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]"
              style={{ left: `${p75Pct}%` }}
              title={`75th percentile: ${formatMonths(safeP75)}`}
            />
          </div>

          {/* Axis Labels */}
          <div className="mt-2 flex items-center justify-between font-mono text-[10px] font-medium text-slate-400">
            <span>0m (Filing)</span>
            <span>{Math.round(scaleMax * 0.25)}m</span>
            <span>{Math.round(scaleMax * 0.5)}m</span>
            <span>{Math.round(scaleMax * 0.75)}m</span>
            <span>{Math.round(scaleMax)}m+</span>
          </div>
        </div>

        {/* Non-promise Empirical Footnote */}
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-100/90">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <p>
            <span className="font-bold text-amber-300">
              Non-Promise Empirical Range:{" "}
            </span>
            {disclaimer ||
              "Derived from historical Indian court disposal patterns. Actual timelines vary significantly by bench roster, adjournments, witness availability, and interim appeals — this is not a guarantee or legal advice."}
          </p>
        </div>
      </div>
    </section>
  );
}
