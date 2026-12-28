"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Clock,
  FileSearch,
  FileSignature,
  Fingerprint,
  HeartHandshake,
  Loader2,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { GuidedDrafterPanel } from "@/components/toolkit/GuidedDrafterPanel";
import { Bsa63SealerPanel } from "@/components/toolkit/Bsa63SealerPanel";
import { NyayaClockPanel } from "@/components/toolkit/NyayaClockPanel";
import { ContractScannerPanel } from "@/components/toolkit/ContractScannerPanel";
import { NalsaRouterPanel } from "@/components/toolkit/NalsaRouterPanel";

type ToolkitTabId = "drafter" | "bsa63" | "clock" | "contract" | "nalsa";

interface ToolkitTab {
  id: ToolkitTabId;
  label: string;
  tagline: string;
  statute: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}

const TOOLKIT_TABS: ToolkitTab[] = [
  {
    id: "drafter",
    label: "Guided Drafter",
    tagline: "Zero FIR, § 138, RTI & Consumer",
    statute: "BNSS · NI Act · RTI",
    icon: FileSignature,
    accent: "text-amber-400",
  },
  {
    id: "bsa63",
    label: "BSA § 63 Sealer",
    tagline: "SHA-256 Digital Evidence Cert",
    statute: "BSA 2023 § 63(4)",
    icon: Fingerprint,
    accent: "text-emerald-400",
  },
  {
    id: "clock",
    label: "NyayaClock",
    tagline: "Deterministic Limitation + .ICS",
    statute: "NI § 138 · BNSS § 187",
    icon: Clock,
    accent: "text-sky-400",
  },
  {
    id: "contract",
    label: "Contract Shield",
    tagline: "Red / Amber / Green Clause Audit",
    statute: "ICA § 23/27/74 · RBI",
    icon: FileSearch,
    accent: "text-rose-400",
  },
  {
    id: "nalsa",
    label: "NALSA & Lok Adalat",
    tagline: "Free Legal Aid & § 12A Screener",
    statute: "LSA Act § 12 · CCA § 12A",
    icon: HeartHandshake,
    accent: "text-emerald-400",
  },
];

function isValidTab(value: string | null): value is ToolkitTabId {
  return (
    value === "drafter" ||
    value === "bsa63" ||
    value === "clock" ||
    value === "contract" ||
    value === "nalsa"
  );
}

function ToolkitHubContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryTab = searchParams.get("tab");

  const [activeTab, setActiveTab] = useState<ToolkitTabId>(
    isValidTab(queryTab) ? queryTab : "drafter"
  );

  useEffect(() => {
    if (isValidTab(queryTab)) {
      setActiveTab(queryTab);
    }
  }, [queryTab]);

  const handleSelectTab = (tabId: ToolkitTabId) => {
    setActiveTab(tabId);
    router.replace(`/toolkit?tab=${tabId}`, { scroll: false });
  };

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Obsidian Legal Toolkit Command Hub Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#070B14] px-6 py-6 text-white shadow-[0_24px_60px_rgba(7,11,20,0.32)] sm:px-8 sm:py-7">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-amber-500/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-emerald-500/12 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 max-w-3xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Indian Statutory Action Suite
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-amber-200">
                <Sparkles className="h-3 w-3 text-amber-400" aria-hidden="true" />
                5 Court-Ready Instruments
              </span>
            </div>

            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
              NyayaMitra{" "}
              <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-orange-400 bg-clip-text text-transparent">
                Legal Toolkit Command Hub
              </span>
            </h1>

            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Draft statutory notices, cryptographically seal BSA § 63(4)
              electronic evidence, compute deterministic limitation deadlines,
              audit predatory contracts, and route NALSA § 12 free legal aid.
            </p>
          </div>

          {/* Quick Link Pill to /predict#compare (SC Precedent Matrix) */}
          <div className="flex shrink-0 items-center">
            <Link
              href="/predict#compare"
              className="group inline-flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs font-bold text-amber-200 shadow-lg transition hover:border-amber-300 hover:bg-amber-400 hover:text-[#070B14]"
            >
              <Scale className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>SC Precedent Matrix</span>
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>

        {/* 5 Tactile Bento Tab Cards */}
        <div className="relative mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {TOOLKIT_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`group relative flex min-w-0 flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                  isActive
                    ? "border-amber-400/80 bg-white/12 text-white shadow-[0_8px_24px_rgba(217,119,6,0.2)]"
                    : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                      isActive
                        ? "bg-amber-400/20 ring-1 ring-amber-400/50"
                        : "bg-white/[0.06]"
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${tab.accent}`} />
                  </span>
                  {isActive && (
                    <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#F59E0B]" />
                  )}
                </div>
                <span className="mt-2.5 text-xs font-bold tracking-tight text-white">
                  {tab.label}
                </span>
                <span className="mt-0.5 text-[11px] leading-snug text-slate-300/85">
                  {tab.tagline}
                </span>
                <span className="mt-2 font-mono text-[9px] font-semibold uppercase tracking-wider text-amber-300/90">
                  {tab.statute}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Panel with Smooth Framer Motion AnimatePresence Transition */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
        >
          {activeTab === "drafter" && <GuidedDrafterPanel />}
          {activeTab === "bsa63" && <Bsa63SealerPanel />}
          {activeTab === "clock" && <NyayaClockPanel />}
          {activeTab === "contract" && <ContractScannerPanel />}
          {activeTab === "nalsa" && <NalsaRouterPanel />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function ToolkitPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-slate-200 bg-white p-10 text-sm font-semibold text-slate-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#D97706]" />
          Loading Indian Legal Toolkit…
        </div>
      }
    >
      <ToolkitHubContent />
    </Suspense>
  );
}
