"use client";

import React from "react";
import { Scale, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";

interface DisclaimerBannerProps {
  position?: "top" | "bottom";
}

export function DisclaimerBanner({
  position = "bottom",
}: DisclaimerBannerProps) {
  const { t } = useApp();

  if (position === "top") {
    return (
      <div
        role="note"
        aria-label="Legal Disclaimer"
        className="w-full border-b border-white/10 bg-[#070B14] text-slate-200"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-1.5 text-center text-[11px] font-medium tracking-wide">
          <Scale
            className="h-3.5 w-3.5 shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <span>{t.disclaimer}</span>
        </div>
      </div>
    );
  }

  return (
    <footer
      role="contentinfo"
      aria-label="Legal Disclaimer"
      className="sticky bottom-0 z-30 w-full border-t border-white/10 bg-[#070B14]/95 text-slate-300 backdrop-blur-xl shadow-[0_-8px_28px_-12px_rgba(7,11,20,0.65)]"
    >
      <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-amber-400/40 to-transparent" />
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-2 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
        <div className="flex items-center gap-2 text-[11px] leading-relaxed tracking-wide text-slate-300 sm:text-xs">
          <Scale
            className="h-3.5 w-3.5 shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <span className="font-medium text-slate-200">{t.disclaimer}</span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10.5px] font-medium tracking-tight text-emerald-300">
          <ShieldCheck className="h-3 w-3 text-emerald-400" aria-hidden="true" />
          {t.verifiedBadge}
        </span>
      </div>
    </footer>
  );
}
