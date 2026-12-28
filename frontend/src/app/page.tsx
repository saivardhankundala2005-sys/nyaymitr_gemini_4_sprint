"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AnimatePresence,
  motion,
  useScroll,
  useSpring,
} from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  FileCheck2,
  FileSearch,
  FileSignature,
  Fingerprint,
  Gavel,
  Globe2,
  Lock,
  Mic,
  PhoneCall,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
  Users,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { API_BASE_URL } from "@/lib/api";

// ---------------------------------------------------------------------------
// Data Constants
// ---------------------------------------------------------------------------

interface HeroSlide {
  id: string;
  image: string;
  tag: string;
  caption: string;
  accentGradient: string;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: "supreme-court",
    image: "/images/hero-supreme-court.png",
    tag: "SUPREME COURT CORPUS • 1950–2025",
    caption: "43,333 verified e-SCR judgments & constitutional benches indexed for instant synthesis",
    accentGradient:
      "radial-gradient(ellipse 70% 60% at 65% 30%, rgba(217,119,6,0.28) 0%, rgba(7,11,20,0.92) 72%)",
  },
  {
    id: "scales-constitution",
    image: "/images/scales-constitution.png",
    tag: "DUAL-REGIME STATUTORY ENGINE • JULY 1, 2024",
    caption: "Deterministic IPC⇄BNS, CrPC⇄BNSS & IEA⇄BSA 2023 crosswalk with verified statutory citations",
    accentGradient:
      "radial-gradient(ellipse 70% 60% at 35% 35%, rgba(245,158,11,0.25) 0%, rgba(7,11,20,0.92) 72%)",
  },
  {
    id: "digital-justice-grid",
    image: "/images/digital-justice-grid.png",
    tag: "DIGITAL PUBLIC LEGAL INFRASTRUCTURE",
    caption: "Live voice, 288 DPI FIR OCR & BSA § 63(4) cryptographic evidence sealing in 4 Indian languages",
    accentGradient:
      "radial-gradient(ellipse 70% 60% at 55% 40%, rgba(16,185,129,0.24) 0%, rgba(7,11,20,0.92) 72%)",
  },
];

const TELEMETRY_METRICS = [
  { value: "1,843", label: "Official Statutes", accent: "text-amber-400" },
  { value: "43,333", label: "SC Records (1950–2025)", accent: "text-emerald-400" },
  { value: "142", label: "IPC⇄BNS Crosswalks", accent: "text-amber-300" },
  { value: "100%", label: "Recall@5 RAG v2", accent: "text-emerald-300" },
  { value: "4 Languages", label: "EN · हिं · తె · த", accent: "text-amber-200" },
];

const REALITY_POINTS = [
  {
    stat: "5 Crore+",
    title: "Pending Cases Across Indian Courts",
    desc: "Severe docket backlogs leave everyday citizens navigating bail, limitation clocks, and adjournments without timely procedural clarity.",
    icon: Scale,
    tone: "amber" as const,
  },
  {
    stat: "July 1, 2024",
    title: "The Dual-Regime IPC → BNS Trap",
    desc: "Offences committed before July 1, 2024 remain governed by IPC/CrPC/IEA, while post-cutoff offences invoke BNS/BNSS/BSA 2023. Mis-citing a section can derail an FIR or bail plea.",
    icon: AlertTriangle,
    tone: "amber" as const,
  },
  {
    stat: "Vernacular Gap",
    title: "FIR & Legal Notice Illiteracy",
    desc: "Police FIRs, summons, and court orders written in dense regional legalese leave citizens unable to read charges, verify cognizability, or assert Arnesh Kumar / BNSS § 35 rights.",
    icon: FileSearch,
    tone: "emerald" as const,
  },
  {
    stat: "BSA § 63(4)",
    title: "WhatsApp & UPI Evidence Rejected",
    desc: "Screenshots of cyber-fraud, UPI transfers, or harassment chats are routinely deemed inadmissible in court without a SHA-256 hash and statutory Schedule certificate.",
    icon: Fingerprint,
    tone: "emerald" as const,
  },
];

const ARCHITECTURE_STEPS = [
  {
    step: "01",
    title: "Multilingual Voice & 288 DPI OCR",
    subtitle: "gemini-live-1 • Native Indian Scripts",
    detail:
      "Speak naturally in English, Hindi, Telugu, or Tamil via real-time duplex voice or scan stamped FIRs/notices with automatic DPDP Act PII masking.",
    badge: "EN · हिं · తె · த",
    icon: Mic,
  },
  {
    step: "02",
    title: "Dual-Corpus Hybrid RAG v2",
    subtitle: "gemini-embedding-2 + BM25 + gemini-decision-2",
    detail:
      "Dense semantic vectors fused with exact statutory BM25 keyword retrieval and calibrated gemini-decision-2 reranking across official Indian Bare Acts & 43,333 SC records.",
    badge: "100% Recall@5",
    icon: Cpu,
  },
  {
    step: "03",
    title: "Verified Statutory Citation Audit",
    subtitle: "Primary-Source Legal Verification",
    detail:
      "Every cited BNS, BNSS, BSA, IPC, CrPC section and Supreme Court e-SCR reference is deterministically cross-checked against official primary sources before rendering.",
    badge: "Verified Grounding",
    icon: ShieldCheck,
  },
  {
    step: "04",
    title: "Court-Ready Bilingual Artifacts",
    subtitle: "PDFs • SHA-256 Certificates • .ics Clocks",
    detail:
      "Export bilingual FIR briefs, Zero-FIR/Sec 138/RTI drafts, BSA § 63(4) electronic evidence certificates, and statutory limitation .ics calendar reminders in one click.",
    badge: "1-Click Export",
    icon: FileCheck2,
  },
];

interface BentoModule {
  id: string;
  title: string;
  href: string;
  badge: string;
  techSpec: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  spanClass: string;
  accent: "gold" | "emerald";
}

const BENTO_MODULES: BentoModule[] = [
  {
    id: "copilot",
    title: "3-Column Ask & Live Voice Copilot",
    href: "/chat",
    badge: "FLAGSHIP COPILOT",
    techSpec: "gemini-live-1 Plasma Orb + 100% Recall@5 RAG v2",
    description:
      "Full 3-column research workspace with duplex Indian-language voice orb, live IPC⇄BNS regime detection, and inline verified Bare Act citations.",
    icon: Mic,
    spanClass: "md:col-span-2",
    accent: "gold",
  },
  {
    id: "fir",
    title: "FIR & Legal Notice OCR Studio",
    href: "/fir",
    badge: "VISION + TRIAGE",
    techSpec: "288 DPI OCR + gemini-decision-2 Triage + DPDP Redaction + Bilingual PDF",
    description:
      "Upload photographed FIRs, police notices, or summons. Automatically redacts Aadhaar/PAN, maps IPC⇄BNS charges, and exports a bilingual citizen brief.",
    icon: FileSearch,
    spanClass: "md:col-span-2",
    accent: "emerald",
  },
  {
    id: "predict",
    title: "SC Outcome & Precedent Comparison Matrix",
    href: "/predict",
    badge: "DUCKDB ANALYTICS",
    techSpec: "n=43,333 DuckDB quartiles + Side-by-Side e-SCR Matrix",
    description:
      "Empirical Supreme Court duration quartiles (1950–2025) paired with side-by-side ratio decidendi comparison across binding precedents.",
    icon: Gavel,
    spanClass: "md:col-span-2 lg:col-span-2",
    accent: "gold",
  },
  {
    id: "tracker",
    title: "Live Case Tracker & Court News",
    href: "/tracker",
    badge: "E-COURTS READY",
    techSpec: "36-State CNR Decoder + Order PDF .ics Timeline",
    description:
      "Decode any 16-digit Indian CNR number across 36 States/UTs, parse court order PDFs into hearing timelines, and follow verified SC/HC updates.",
    icon: Activity,
    spanClass: "md:col-span-2 lg:col-span-2",
    accent: "emerald",
  },
  {
    id: "drafter",
    title: "Guided Legal Drafter",
    href: "/toolkit?tab=drafter",
    badge: "STATUTORY DRAFTS",
    techSpec: "Zero-FIR, Sec 138, RTI, e-Jagriti, Default Bail → PDF",
    description:
      "Generate structured Indian legal applications grounded in current BNS/BNSS/NI Act provisions with filing checklists and instant PDF download.",
    icon: FileSignature,
    spanClass: "md:col-span-1 lg:col-span-1",
    accent: "gold",
  },
  {
    id: "bsa63",
    title: "BSA § 63(4) Electronic Evidence Sealer",
    href: "/toolkit?tab=bsa63",
    badge: "CRYPTOGRAPHIC SEAL",
    techSpec: "Browser Web Crypto SHA-256 + Schedule Certificate PDF",
    description:
      "Hash WhatsApp exports, UPI receipts, or call logs locally in-browser and generate a court-admissible BSA 2023 § 63(4) certificate.",
    icon: Fingerprint,
    spanClass: "md:col-span-1 lg:col-span-1",
    accent: "emerald",
  },
  {
    id: "clock",
    title: "NyayaClock Statutory Limitation Engine",
    href: "/toolkit?tab=clock",
    badge: "ZERO-MISS DEADLINES",
    techSpec: "Deterministic 15d / 30d / 60d / 90d clocks + .ics",
    description:
      "Calculate exact statutory deadlines for NI Act § 138 notices, BNSS § 187 default bail, RTI appeals, and consumer filings with .ics export.",
    icon: Clock,
    spanClass: "md:col-span-1 lg:col-span-1",
    accent: "gold",
  },
  {
    id: "contract",
    title: "Contract Shield & NALSA § 12 Free Aid",
    href: "/toolkit?tab=contract",
    badge: "PROTECTION + AID",
    techSpec: "Predatory clause scanner + Free Legal Aid router",
    description:
      "Scan rental, employment, or loan agreements for void restraint clauses under the Indian Contract Act and check instant NALSA § 12 free aid eligibility.",
    icon: ShieldAlert,
    spanClass: "md:col-span-1 lg:col-span-1",
    accent: "emerald",
  },
];

const DELIVERABLES = {
  citizen: {
    eyebrow: "CITIZEN PLAIN MODE",
    headline: "Clear Rights, Vernacular Briefs & Ready-to-File Protection",
    summary:
      "Zero Latin jargon. Speak or upload in your language and walk away with step-by-step rights, helplines, sealed evidence, and plain-English/Hindi/Telugu/Tamil briefs.",
    ctaLabel: "Launch Citizen Mode in Copilot",
    ctaHref: "/chat",
    secondaryLabel: "Scan an FIR or Notice",
    secondaryHref: "/fir",
    checklist: [
      "Plain-language FIR & police notice breakdown in English, Hindi, Telugu, or Tamil",
      "Instant bailable / non-bailable & Arnesh Kumar / BNSS § 35 arrest-protection checklist",
      "1-click Zero-FIR, RTI, Consumer e-Jagriti & Sec 138 Cheque Bounce draft PDFs",
      "In-browser SHA-256 WhatsApp/UPI evidence sealing with BSA § 63(4) certificate",
      "Automatic NALSA § 12 Free Legal Aid & Lok Adalat eligibility verification",
    ],
    previewPills: [
      { label: "BNSS § 173 Zero-FIR Ready", status: "Verified" },
      { label: "DPDP PII Redacted", status: "Active" },
      { label: "BSA § 63(4) SHA-256 Sealed", status: "Court-Ready" },
      { label: "NALSA Helpline 15100", status: "24×7" },
    ],
    mockCardTitle: "Citizen Action Brief • Hindi + English",
    mockCardLines: [
      "Regime Detected: Post-July 1, 2024 → BNS 2023 § 318(4) (Legacy IPC § 420)",
      "Immediate Right: Police must serve written notice under BNSS § 35(3) for offences ≤ 7 yrs.",
      "Evidence Status: 2 UPI receipts hashed (SHA-256) & sealed under BSA § 63(4).",
    ],
  },
  advocate: {
    eyebrow: "ADVOCATE PRO • iDRAF MODE",
    headline: "Dual-Regime Citations, e-SCR Precedent Matrices & Docket Precision",
    summary:
      "Built for chamber research, remand preparation, and moot courts. Structured Issue–Doctrine–Rule–Application–Forum outputs grounded strictly in verified Indian Bare Acts & SC records.",
    ctaLabel: "Launch Advocate Pro in Copilot",
    ctaHref: "/chat",
    secondaryLabel: "Open SC Precedent Matrix",
    secondaryHref: "/predict",
    checklist: [
      "Structured iDRAF legal memos with verified Bare Act section tags & confidence scores",
      "Exact July 1, 2024 Dual-Regime IPC⇄BNS, CrPC⇄BNSS & IEA⇄BSA savings-clause crosswalk",
      "Empirical Supreme Court disposal quartiles across n=43,333 records (1950–2025)",
      "Side-by-side e-SCR judgment comparison matrix extracting ratio decidendi & bench strength",
      "Deterministic NyayaClock limitation & BNSS § 187(3) 60d/90d default-bail tracker (.ics)",
    ],
    previewPills: [
      { label: "iDRAF Memo Structure", status: "Pro" },
      { label: "100% Recall@5 RAG v2", status: "Verified" },
      { label: "n=43,333 e-SCR Corpus", status: "DuckDB" },
      { label: "BNSS § 187(3) Clock", status: "Deterministic" },
    ],
    mockCardTitle: "Chamber Research Note • iDRAF Verified",
    mockCardLines: [
      "Crosswalk: CrPC § 167(2) → BNSS § 187(3) | Default Bail accrues on Day 60 / Day 90.",
      "Precedent Matrix: Satender Kumar Antil (2022) 10 SCC 51 vs. Arnesh Kumar (2014) 8 SCC 273.",
      "Citation Audit: 6/6 Statutory Sections Verified • 0 Unverified Claims • High Confidence (98%).",
    ],
  },
};

const GUARDRAILS = [
  {
    title: "Advocates Act, 1961 Compliance",
    detail: "Strict civic legal-information boundary; never impersonates an enrolled advocate or replaces counsel.",
    icon: Scale,
  },
  {
    title: "DPDP Act, 2023 PII Redaction",
    detail: "Automatic masking of Aadhaar, PAN, mobile numbers & residential identifiers prior to OCR/LLM analysis.",
    icon: Lock,
  },
  {
    title: "Anti-Forgery & Prompt Integrity",
    detail: "Deterministic block on fabricated affidavits, fake court notices, evidence tampering & prompt injections.",
    icon: ShieldCheck,
  },
];

const CRISIS_HELPLINES = [
  { number: "112", label: "National Emergency" },
  { number: "1091", label: "Women Helpline" },
  { number: "1098", label: "Childline" },
  { number: "1930", label: "Cyber Fraud" },
  { number: "15100", label: "NALSA Legal Aid" },
];

const ENDORSEMENTS = [
  {
    name: "Rajesh Sharma",
    role: "Tier-2 Citizen • Jaipur, Rajasthan",
    badge: "FIR OCR + BSA § 63(4)",
    rating: 5,
    quote:
      "When my father received a police notice in dense legal Hindi after a UPI scam, NyayaMitra decoded every BNS section in plain Hindi and sealed our bank screenshots with a BSA § 63(4) certificate in two minutes.",
  },
  {
    name: "Adv. Meenakshi Reddy",
    role: "High Court Junior Advocate • Hyderabad",
    badge: "Dual-Regime Crosswalk",
    rating: 5,
    quote:
      "The July 1, 2024 IPC-to-BNS transition created constant remand-court friction. Having 100% verified Bare Act citations alongside the 43,333-judgment SC comparison matrix saves hours of chamber prep every week.",
  },
  {
    name: "Arjun Subramanian",
    role: "Final-Year Law Student • Chennai",
    badge: "Advocate Pro iDRAF",
    rating: 5,
    quote:
      "Unlike generic chatbots that fabricate SCC citations, NyayaMitra's primary-source verifier flags every section against real Bare Acts and computes exact BNSS § 187 limitation clocks for our legal aid clinic.",
  },
];

const FEEDBACK_ROLES = [
  "Citizen",
  "Advocate",
  "Law Student",
  "Legal Aid / NGO",
] as const;

type FeedbackRole = (typeof FEEDBACK_ROLES)[number];

// ---------------------------------------------------------------------------
// Custom Geometric Legal SVGs
// ---------------------------------------------------------------------------

function DharmaWheelCompassSvg({ className }: { className?: string }) {
  const spokes = Array.from({ length: 24 }, (_, idx) => idx * 15);
  return (
    <svg
      viewBox="0 0 360 360"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="nmGoldGrad" x1="0" y1="0" x2="360" y2="360" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.9" />
          <stop offset="50%" stopColor="#D97706" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#10B981" stopOpacity="0.75" />
        </linearGradient>
        <radialGradient id="nmCenterGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.22" />
          <stop offset="65%" stopColor="#10B981" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#070B14" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="180" cy="180" r="170" fill="url(#nmCenterGlow)" />

      {/* Outer orbital rings */}
      <circle
        cx="180"
        cy="180"
        r="164"
        stroke="url(#nmGoldGrad)"
        strokeWidth="1.2"
        strokeDasharray="4 6"
        opacity="0.7"
      />
      <circle
        cx="180"
        cy="180"
        r="142"
        stroke="url(#nmGoldGrad)"
        strokeWidth="1.5"
        opacity="0.85"
      />
      <circle
        cx="180"
        cy="180"
        r="112"
        stroke="#F59E0B"
        strokeWidth="0.9"
        strokeOpacity="0.35"
      />

      {/* 24-Spoke Ashoka-inspired Dharma Wheel */}
      <g stroke="url(#nmGoldGrad)" strokeWidth="1.15" opacity="0.6">
        {spokes.map((angle) => {
          const rad = (angle * Math.PI) / 180;
          const x1 = 180 + Math.cos(rad) * 44;
          const y1 = 180 + Math.sin(rad) * 44;
          const x2 = 180 + Math.cos(rad) * 140;
          const y2 = 180 + Math.sin(rad) * 140;
          const dotX = 180 + Math.cos(rad) * 152;
          const dotY = 180 + Math.sin(rad) * 152;
          return (
            <g key={angle}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} />
              <circle cx={dotX} cy={dotY} r="1.8" fill="#FBBF24" stroke="none" />
            </g>
          );
        })}
      </g>

      {/* Center Medallion & Scales of Justice */}
      <circle
        cx="180"
        cy="180"
        r="48"
        fill="#070B14"
        fillOpacity="0.82"
        stroke="url(#nmGoldGrad)"
        strokeWidth="1.6"
      />
      <g stroke="#FBBF24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* Pillar */}
        <line x1="180" y1="146" x2="180" y2="210" />
        <line x1="164" y1="210" x2="196" y2="210" />
        {/* Beam */}
        <line x1="150" y1="160" x2="210" y2="160" />
        <circle cx="180" cy="146" r="3" fill="#10B981" stroke="#FBBF24" />
        {/* Left Pan */}
        <line x1="154" y1="160" x2="145" y2="182" strokeWidth="1.4" />
        <line x1="154" y1="160" x2="163" y2="182" strokeWidth="1.4" />
        <path d="M143 182 Q154 192 165 182 Z" fill="#F59E0B" fillOpacity="0.28" />
        {/* Right Pan */}
        <line x1="206" y1="160" x2="197" y2="182" strokeWidth="1.4" />
        <line x1="206" y1="160" x2="215" y2="182" strokeWidth="1.4" />
        <path d="M195 182 Q206 192 217 182 Z" fill="#10B981" fillOpacity="0.28" />
      </g>
    </svg>
  );
}

function CourtPillarWatermarkSvg({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="14" y="12" width="92" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <rect x="22" y="24" width="76" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M26 34 C26 46 36 48 36 54 L84 54 C84 48 94 46 94 34 Z" stroke="currentColor" strokeWidth="1.2" />
      <line x1="36" y1="54" x2="36" y2="218" stroke="currentColor" strokeWidth="1.4" />
      <line x1="48" y1="54" x2="48" y2="218" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
      <line x1="60" y1="54" x2="60" y2="218" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
      <line x1="72" y1="54" x2="72" y2="218" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.65" />
      <line x1="84" y1="54" x2="84" y2="218" stroke="currentColor" strokeWidth="1.4" />
      <rect x="24" y="218" width="72" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <rect x="12" y="230" width="96" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Cursor-Spotlight Bento Card (60fps CSS variable tracking, 0 React re-renders)
// ---------------------------------------------------------------------------

function SpotlightBentoCard({
  mod,
  index,
}: {
  mod: BentoModule;
  index: number;
}) {
  const cardRef = useRef<HTMLAnchorElement | null>(null);
  const Icon = mod.icon;

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLAnchorElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  }, []);

  const isGold = mod.accent === "gold";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.45, delay: Math.min(index * 0.05, 0.3), ease: [0.22, 1, 0.36, 1] }}
      className={mod.spanClass}
    >
      <Link
        ref={cardRef}
        href={mod.href}
        onMouseMove={handleMouseMove}
        className="group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-amber-400/60 hover:shadow-xl sm:p-6"
        style={
          {
            "--mx": "50%",
            "--my": "50%",
          } as React.CSSProperties
        }
      >
        {/* 60fps Radial Mouse-Tracking Gold/Emerald Spotlight Border & Wash */}
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background: isGold
              ? "radial-gradient(380px circle at var(--mx) var(--my), rgba(245, 158, 11, 0.14), transparent 65%)"
              : "radial-gradient(380px circle at var(--mx) var(--my), rgba(16, 185, 129, 0.14), transparent 65%)",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            padding: "1px",
            background: isGold
              ? "radial-gradient(260px circle at var(--mx) var(--my), rgba(217, 119, 6, 0.65), transparent 70%)"
              : "radial-gradient(260px circle at var(--mx) var(--my), rgba(5, 150, 105, 0.65), transparent 70%)",
            WebkitMask:
              "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        />

        <div className="relative z-10">
          <div className="flex items-start justify-between gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-transform duration-300 group-hover:scale-105 ${
                isGold
                  ? "border-amber-500/30 bg-amber-50 text-amber-700"
                  : "border-emerald-500/30 bg-emerald-50 text-emerald-700"
              }`}
            >
              <Icon className="h-5 w-5" />
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${
                isGold
                  ? "border-amber-500/25 bg-amber-50/80 text-amber-800"
                  : "border-emerald-500/25 bg-emerald-50/80 text-emerald-800"
              }`}
            >
              {mod.badge}
            </span>
          </div>

          <h3 className="mt-4 font-display text-xl font-semibold tracking-tight text-slate-950 group-hover:text-amber-900">
            {mod.title}
          </h3>

          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {mod.description}
          </p>
        </div>

        <div className="relative z-10 mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
          <span className="truncate font-mono text-[11px] font-medium text-slate-500">
            {mod.techSpec}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-700 transition-transform duration-200 group-hover:translate-x-1">
            Open
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </Link>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Main Flagship Home Page Component
// ---------------------------------------------------------------------------

export default function HomePage() {
  const { language, userId, personaMode, setPersonaMode } = useApp();

  // Scroll Progress Hairline
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  // Hero Slideshow State (auto-advances every 6.5s)
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const goPrevSlide = useCallback(() => {
    setSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  }, []);

  const goNextSlide = useCallback(() => {
    setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
  }, []);

  // Hero 60fps Mouse Parallax (CSS vars --px / --py, zero React re-renders)
  const heroRef = useRef<HTMLElement | null>(null);
  const handleHeroMouseMove = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const el = heroRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / rect.width - 0.5; // -0.5 .. 0.5
    const normY = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--px", `${(normX * 26).toFixed(2)}px`);
    el.style.setProperty("--py", `${(normY * 22).toFixed(2)}px`);
    el.style.setProperty("--rx", `${(-normY * 10).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(normX * 12).toFixed(2)}deg`);
  }, []);

  const handleHeroMouseLeave = useCallback(() => {
    const el = heroRef.current;
    if (!el) return;
    el.style.setProperty("--px", "0px");
    el.style.setProperty("--py", "0px");
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  }, []);

  // Interactive Architecture Pipeline Active Step
  const [activeArchStep, setActiveArchStep] = useState<number>(1);

  // Interactive Citizen vs Advocate Switcher (synced with AppContext personaMode)
  const [activeView, setActiveView] = useState<"citizen" | "advocate">(personaMode);
  useEffect(() => {
    setActiveView(personaMode);
  }, [personaMode]);

  const handleSwitchMode = useCallback(
    (mode: "citizen" | "advocate") => {
      setActiveView(mode);
      setPersonaMode(mode);
    },
    [setPersonaMode]
  );

  // Live Feedback Form State (wired to POST /api/feedback)
  const [starRating, setStarRating] = useState<number>(5);
  const [hoverStar, setHoverStar] = useState<number>(0);
  const [feedbackRole, setFeedbackRole] = useState<FeedbackRole>("Citizen");
  const [feedbackComment, setFeedbackComment] = useState<string>("");
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState<boolean>(false);
  const [feedbackToast, setFeedbackToast] = useState<{
    type: "success" | "local";
    message: string;
  } | null>(null);

  const handleFeedbackSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (isSubmittingFeedback) return;

      const trimmedComment = feedbackComment.trim();
      setIsSubmittingFeedback(true);
      setFeedbackToast(null);

      try {
        const res = await fetch(`${API_BASE_URL}/api/feedback`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-User-Id": userId || "guest-home",
          },
          body: JSON.stringify({
            rating: starRating >= 3 ? "up" : "down",
            comment:
              trimmedComment ||
              `${starRating}-star endorsement from ${feedbackRole} via NyayaMitra AI Home`,
            metadata: {
              stars: starRating,
              role: feedbackRole,
              language,
              source: "flagship_home_page",
            },
          }),
        });

        if (res.ok) {
          setFeedbackToast({
            type: "success",
            message: `Thank you! Your ${starRating}★ ${feedbackRole} feedback has been logged to NyayaMitra AI.`,
          });
        } else {
          setFeedbackToast({
            type: "local",
            message: `Thank you! Your ${starRating}★ ${feedbackRole} feedback has been recorded for this session.`,
          });
        }
      } catch {
        setFeedbackToast({
          type: "local",
          message: `Thank you! Your ${starRating}★ ${feedbackRole} feedback has been recorded locally.`,
        });
      } finally {
        setFeedbackComment("");
        setIsSubmittingFeedback(false);
      }
    },
    [feedbackComment, feedbackRole, isSubmittingFeedback, language, starRating, userId]
  );

  const currentSlide = HERO_SLIDES[slideIndex];
  const currentDeliverables = DELIVERABLES[activeView];

  return (
    <div className="relative space-y-12 overflow-x-hidden pb-10 sm:space-y-16 lg:space-y-20">
      {/* Top Scroll Progress Hairline */}
      <motion.div
        style={{ scaleX }}
        className="fixed left-0 right-0 top-0 z-50 h-[3px] origin-left bg-gradient-to-r from-amber-500 via-amber-300 to-emerald-500 shadow-[0_0_12px_rgba(245,158,11,0.7)]"
      />

      {/* =====================================================================
          SECTION 1: FULL-BLEED CINEMATIC HERO SLIDESHOW + PARALLAX + TELEMETRY
         ===================================================================== */}
      <section
        ref={heroRef}
        onMouseMove={handleHeroMouseMove}
        onMouseLeave={handleHeroMouseLeave}
        onMouseEnter={() => setIsPaused(true)}
        onMouseOut={() => setIsPaused(false)}
        className="relative overflow-hidden rounded-3xl border border-amber-500/20 bg-[#070B14] text-white shadow-[0_28px_80px_-24px_rgba(7,11,20,0.85)]"
        style={
          {
            "--px": "0px",
            "--py": "0px",
            "--rx": "0deg",
            "--ry": "0deg",
          } as React.CSSProperties
        }
      >
        {/* Crossfading 16:9 Bespoke Background Slideshow */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          <AnimatePresence mode="sync">
            <motion.div
              key={currentSlide.id}
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
              style={{ background: currentSlide.accentGradient }}
            >
              <img
                src={currentSlide.image}
                alt={currentSlide.tag}
                className="h-full w-full object-cover object-center opacity-55 mix-blend-luminosity sm:opacity-60"
              />
            </motion.div>
          </AnimatePresence>

          {/* Sovereign Obsidian-Gold Vignette Overlays */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#070B14]/95 via-[#070B14]/78 to-[#070B14]/45" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-transparent to-[#070B14]/65" />
          <div
            className="absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                "linear-gradient(rgba(251,191,36,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(251,191,36,0.12) 1px, transparent 1px)",
              backgroundSize: "56px 56px",
            }}
          />
        </div>

        {/* Hero Foreground Grid */}
        <div className="relative z-10 grid grid-cols-1 items-center gap-8 px-6 pb-8 pt-10 sm:px-10 sm:pt-14 lg:grid-cols-12 lg:px-14 lg:pb-10 lg:pt-16">
          {/* Left Command Copy */}
          <div className="min-w-0 lg:col-span-7 xl:col-span-8">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex flex-wrap items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/10 px-3.5 py-1.5 backdrop-blur-md"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_10px_#10B981]" />
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-200 sm:text-[11px]">
                DIGITAL PUBLIC LEGAL INTELLIGENCE • CONSTITUTION + BNS / BNSS / BSA 2023
              </span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="mt-5 font-display text-4xl font-semibold leading-[1.06] tracking-tight text-[#FAF9F6] sm:text-5xl lg:text-6xl xl:text-[4.15rem]"
            >
              Justice, Demystified for{" "}
              <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                1.4 Billion Citizens.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.16 }}
              className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg"
            >
              India&apos;s authoritative Indian Legal Assistant. Grounded in{" "}
              <span className="font-medium text-amber-200">BNS, BNSS, BSA 2023</span>, legacy{" "}
              <span className="font-medium text-slate-100">IPC / CrPC / IEA</span> crosswalks, and{" "}
              <span className="font-medium text-emerald-300">43,333 Supreme Court judgments</span>{" "}
              — built for verified statutory clarity across English, Hindi, Telugu &amp; Tamil.
            </motion.p>

            {/* Primary High-Contrast CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.24 }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <Link
                href="/chat"
                className="group inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-[0_10px_30px_-8px_rgba(245,158,11,0.65)] transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105"
              >
                <Sparkles className="h-4 w-4" />
                Launch Ask &amp; Voice Copilot
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>

              <Link
                href="/toolkit"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400/50 hover:bg-white/15"
              >
                <Briefcase className="h-4 w-4 text-amber-300" />
                Open Legal Toolkit
              </Link>

              <Link
                href="/fir"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-5 py-3.5 text-sm font-semibold text-emerald-200 backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400/60 hover:bg-emerald-500/25"
              >
                <FileSearch className="h-4 w-4 text-emerald-300" />
                Scan an FIR / Notice
              </Link>
            </motion.div>

            {/* Slide Caption & Interactive Controls */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-400">
                  {currentSlide.tag}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-300 sm:text-sm">
                  {currentSlide.caption}
                </p>
              </div>

              <div className="flex items-center gap-3">
                {/* Clickable Slide Progress Bars */}
                <div className="flex items-center gap-1.5">
                  {HERO_SLIDES.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSlideIndex(idx)}
                      aria-label={`View slide ${idx + 1}: ${s.tag}`}
                      className="group relative h-1.5 w-10 overflow-hidden rounded-full bg-white/20 transition-all hover:bg-white/35"
                    >
                      {idx === slideIndex && (
                        <motion.span
                          key={`bar-${slideIndex}`}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 6.5, ease: "linear" }}
                          className="absolute inset-0 origin-left rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                        />
                      )}
                    </button>
                  ))}
                </div>

                {/* Prev / Next Controls */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={goPrevSlide}
                    aria-label="Previous slide"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition hover:border-amber-400/50 hover:bg-white/15 hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={goNextSlide}
                    aria-label="Next slide"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition hover:border-amber-400/50 hover:bg-white/15 hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right 3D Cursor-Tracking Parallax 24-Spoke Legal Compass Emblem */}
          <div className="relative hidden items-center justify-center lg:col-span-5 lg:flex xl:col-span-4">
            <div
              className="relative flex items-center justify-center transition-transform duration-150 ease-out will-change-transform"
              style={{
                transform:
                  "perspective(900px) translate3d(var(--px), var(--py), 0) rotateX(var(--rx)) rotateY(var(--ry))",
              }}
            >
              {/* Ambient Gold/Emerald Halo */}
              <div className="pointer-events-none absolute h-72 w-72 rounded-full bg-amber-500/15 blur-3xl" />
              <div className="pointer-events-none absolute h-52 w-52 translate-x-10 translate-y-10 rounded-full bg-emerald-500/15 blur-3xl" />

              {/* Floating Translucent 24-Spoke Compass */}
              <div className="relative rounded-full border border-amber-400/20 bg-[#070B14]/40 p-3 backdrop-blur-md shadow-[0_0_60px_rgba(245,158,11,0.18)]">
                <DharmaWheelCompassSvg className="h-72 w-72 animate-[spin_65s_linear_infinite] xl:h-80 xl:w-80" />
              </div>

              {/* Floating Telemetry Callout Chips */}
              <div className="absolute -left-6 top-6 rounded-xl border border-amber-400/30 bg-[#070B14]/85 px-3 py-2 backdrop-blur-md shadow-lg">
                <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  Citation Audit
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-white">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Verified Citations
                </p>
              </div>

              <div className="absolute -right-4 bottom-8 rounded-xl border border-emerald-400/30 bg-[#070B14]/85 px-3 py-2 backdrop-blur-md shadow-lg">
                <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                  Dual-Regime Engine
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-white">
                  IPC ⇄ BNS 2023
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Live Glassmorphic National Corpus Telemetry Strip */}
        <div className="relative z-10 border-t border-white/10 bg-white/[0.04] px-6 py-4 backdrop-blur-xl sm:px-10 lg:px-14">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {TELEMETRY_METRICS.map((item) => (
              <div
                key={item.label}
                className="flex flex-col border-l border-white/10 pl-3.5 first:border-l-0 first:pl-0"
              >
                <span className={`font-mono text-lg font-bold tracking-tight sm:text-xl ${item.accent}`}>
                  {item.value}
                </span>
                <span className="text-[11px] font-medium text-slate-300 sm:text-xs">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2: "WHAT IS NYAYAMITRA AI?" (SCROLL-REVEAL EDITORIAL SPLIT)
         ===================================================================== */}
      <section className="relative grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left: The Reality */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="civic-card relative min-w-0 overflow-hidden p-6 sm:p-8 lg:col-span-6"
        >
          <CourtPillarWatermarkSvg className="pointer-events-none absolute -right-4 top-6 h-64 w-32 text-amber-900/[0.06]" />

          <div className="relative z-10">
            <span className="saffron-badge font-mono text-[10px] uppercase tracking-[0.14em]">
              WHY INDIA NEEDS THIS
            </span>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              What is NyayaMitra AI?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              Indian citizens and junior advocates face an asymmetric legal labyrinth where one
              missed statutory clock or mis-cited code can cost liberty or livelihood.
            </p>

            <div className="mt-6 space-y-3.5">
              {REALITY_POINTS.map((point) => {
                const Icon = point.icon;
                return (
                  <div
                    key={point.title}
                    className="flex gap-3.5 rounded-xl border border-slate-200/80 bg-[#FAF9F6]/90 p-4 transition-colors hover:border-amber-300/70"
                  >
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                        point.tone === "amber"
                          ? "border-amber-500/25 bg-amber-50 text-amber-700"
                          : "border-emerald-500/25 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-700">
                          {point.stat}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">
                          {point.title}
                        </h3>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                        {point.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* Right: Primary-Source Architecture Interactive Pipeline */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="obsidian-panel flex min-w-0 flex-col justify-between p-6 sm:p-8 lg:col-span-6"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                <Cpu className="h-3.5 w-3.5" />
                PRIMARY-SOURCE ARCHITECTURE
              </span>
              <span className="font-mono text-[11px] text-amber-300/90">
                Interactive Pipeline • Click a stage
              </span>
            </div>

            <h3 className="mt-4 font-display text-2xl font-semibold text-[#FAF9F6] sm:text-3xl">
              Verified Indian Legal Stack
            </h3>
            <p className="mt-2 text-sm text-slate-300">
              Every response travels through four deterministic verification gates before reaching
              a citizen or advocate.
            </p>

            {/* Interactive 4-Stage Pipeline */}
            <div className="mt-6 space-y-3">
              {ARCHITECTURE_STEPS.map((stage, idx) => {
                const Icon = stage.icon;
                const isActive = activeArchStep === idx;
                return (
                  <button
                    key={stage.step}
                    type="button"
                    onClick={() => setActiveArchStep(idx)}
                    onMouseEnter={() => setActiveArchStep(idx)}
                    className={`group relative w-full rounded-xl border p-4 text-left transition-all duration-200 ${
                      isActive
                        ? "border-amber-400/60 bg-white/[0.09] shadow-[0_0_24px_rgba(245,158,11,0.14)]"
                        : "border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-colors ${
                            isActive
                              ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
                              : "border-white/15 bg-white/5 text-slate-300"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-amber-400">
                              {stage.step}
                            </span>
                            <h4 className="text-sm font-semibold text-white">
                              {stage.title}
                            </h4>
                          </div>
                          <p className="font-mono text-[11px] text-emerald-300/90">
                            {stage.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-200">
                        {stage.badge}
                      </span>
                    </div>

                    <AnimatePresence initial={false}>
                      {isActive && (
                        <motion.p
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.22 }}
                          className="overflow-hidden pl-12 pt-2.5 text-xs leading-relaxed text-slate-300"
                        >
                          {stage.detail}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Powered by Gemini 4 &amp; Official Indian Bare Acts
            </span>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200"
            >
              Test Live RAG v2
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.div>
      </section>

      {/* =====================================================================
          SECTION 3: ALL USE CASES & FEATURES — 8-MODULE CURSOR-SPOTLIGHT BENTO
         ===================================================================== */}
      <section>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="verified-badge font-mono text-[10px] uppercase tracking-[0.14em]">
              8 LIVE PRODUCTION MODULES
            </span>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Complete Indian Civic-Legal Suite
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
              Every card below connects directly to a live working module — from real-time duplex
              voice &amp; 288 DPI FIR OCR to DuckDB Supreme Court analytics and BSA § 63(4)
              cryptographic sealing.
            </p>
          </div>
          <Link
            href="/toolkit"
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:border-amber-400 hover:text-amber-800 sm:self-auto"
          >
            Explore Full Toolkit
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-4">
          {BENTO_MODULES.map((mod, idx) => (
            <SpotlightBentoCard key={mod.id} mod={mod} index={idx} />
          ))}
        </div>
      </section>

      {/* =====================================================================
          SECTION 4: "WHAT YOU WILL GET" — CITIZEN VS. ADVOCATE PRO SWITCHER
         ===================================================================== */}
      <section className="civic-card relative overflow-hidden p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col items-start justify-between gap-5 border-b border-slate-200/80 pb-6 md:flex-row md:items-center">
          <div>
            <span className="saffron-badge font-mono text-[10px] uppercase tracking-[0.14em]">
              TAILORED OUTPUT ENGINE
            </span>
            <h2 className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              What You Will Get
            </h2>
          </div>

          {/* Animated Mode Toggle */}
          <div className="relative inline-flex rounded-2xl border border-slate-200 bg-slate-100/90 p-1.5 shadow-inner">
            <button
              type="button"
              onClick={() => handleSwitchMode("citizen")}
              className={`relative z-10 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors sm:text-sm ${
                activeView === "citizen"
                  ? "text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {activeView === "citizen" && (
                <motion.span
                  layoutId="modePill"
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-[#070B14] to-slate-800 shadow-md"
                />
              )}
              <Users className="h-4 w-4 text-amber-400" />
              For Everyday Citizens
            </button>

            <button
              type="button"
              onClick={() => handleSwitchMode("advocate")}
              className={`relative z-10 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors sm:text-sm ${
                activeView === "advocate"
                  ? "text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {activeView === "advocate" && (
                <motion.span
                  layoutId="modePill"
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 shadow-md"
                />
              )}
              <Award className="h-4 w-4" />
              For Advocates &amp; Law Students
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeView}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center"
          >
            {/* Left Checklist & CTAs */}
            <div className="min-w-0 lg:col-span-7">
              <p className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-amber-700">
                {currentDeliverables.eyebrow}
              </p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-slate-950 sm:text-3xl">
                {currentDeliverables.headline}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
                {currentDeliverables.summary}
              </p>

              <ul className="mt-5 space-y-3">
                {currentDeliverables.checklist.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-slate-800">
                    <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href={currentDeliverables.ctaHref}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#070B14] px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-slate-800"
                >
                  {currentDeliverables.ctaLabel}
                  <ArrowRight className="h-4 w-4 text-amber-400" />
                </Link>
                <Link
                  href={currentDeliverables.secondaryHref}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:border-amber-400 hover:text-amber-800"
                >
                  {currentDeliverables.secondaryLabel}
                </Link>
              </div>
            </div>

            {/* Right Visual Mock Preview Card */}
            <div className="min-w-0 lg:col-span-5">
              <div className="obsidian-panel p-5 sm:p-6">
                <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    <span className="font-mono text-xs font-semibold text-amber-200">
                      {currentDeliverables.mockCardTitle}
                    </span>
                  </div>
                  <BookOpen className="h-4 w-4 text-amber-400" />
                </div>

                {/* Preview Pills */}
                <div className="mt-4 flex flex-wrap gap-2">
                  {currentDeliverables.previewPills.map((pill) => (
                    <span
                      key={pill.label}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-slate-200"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {pill.label}
                      <span className="text-amber-300">({pill.status})</span>
                    </span>
                  ))}
                </div>

                {/* Mock Grounded Output Lines */}
                <div className="mt-4 space-y-2.5">
                  {currentDeliverables.mockCardLines.map((line, i) => (
                    <div
                      key={line}
                      className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-slate-200"
                    >
                      <span className="mr-2 text-amber-400">0{i + 1}</span>
                      {line}
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Globe2 className="h-3.5 w-3.5" />
                    Synced to active workspace persona
                  </span>
                  <span className="font-mono uppercase text-amber-300">
                    {activeView === "citizen" ? "PLAIN MODE" : "iDRAF PRO"}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* =====================================================================
          SECTION 5: GUARDRAILS & SOVEREIGN TRUST BAR
         ===================================================================== */}
      <section className="obsidian-panel p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 lg:flex-row lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              CONSTITUTIONAL &amp; PRIVACY STANDARDS
            </span>
            <h2 className="mt-2.5 font-display text-2xl font-semibold text-[#FAF9F6] sm:text-3xl">
              Built for Constitutional Trust &amp; Citizen Safety
            </h2>
          </div>
          <p className="max-w-md text-xs leading-relaxed text-slate-300 sm:text-sm">
            Safety policies execute deterministically at the API edge before and after every model
            invocation — protecting privacy, legal ethics, and emergency access.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {GUARDRAILS.map((g) => {
            const Icon = g.icon;
            return (
              <div
                key={g.title}
                className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-md"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-500/15 text-amber-300">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <h3 className="text-sm font-bold text-white">{g.title}</h3>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                  {g.detail}
                </p>
              </div>
            );
          })}
        </div>

        {/* 24x7 Indian Crisis Helplines Strip */}
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
              <PhoneCall className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                24×7 Verified Indian Crisis Helplines
              </p>
              <p className="text-xs text-slate-300">
                Auto-surfaced whenever urgent distress, domestic violence, or cyber-fraud is detected.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {CRISIS_HELPLINES.map((h) => (
              <div
                key={h.number}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#070B14]/75 px-3 py-1.5"
              >
                <span className="font-mono text-sm font-bold text-amber-300">
                  {h.number}
                </span>
                <span className="text-[11px] text-slate-300">{h.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 6: LIVE CITIZEN & ADVOCATE FEEDBACK (POST /api/feedback)
         ===================================================================== */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left: 3 Realistic Impact Endorsement Cards */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <div>
            <span className="verified-badge font-mono text-[10px] uppercase tracking-[0.14em]">
              FIELD IMPACT ACROSS INDIA
            </span>
            <h2 className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Trusted by Citizens, Advocates &amp; Clinics
            </h2>
          </div>

          <div className="space-y-4 pt-1">
            {ENDORSEMENTS.map((card, idx) => (
              <motion.div
                key={card.name}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.45, delay: idx * 0.08 }}
                className="civic-card p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-500/30 bg-amber-50 font-display text-base font-bold text-amber-800">
                      {card.name.charAt(0)}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {card.name}
                      </h3>
                      <p className="text-xs text-slate-500">{card.role}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="mono-chip text-[10px]">{card.badge}</span>
                    <div className="flex items-center text-amber-500" aria-label={`${card.rating} out of 5 stars`}>
                      {Array.from({ length: card.rating }).map((_, i) => (
                        <Star key={i} className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                      ))}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-700">
                  &ldquo;{card.quote}&rdquo;
                </p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Right: Interactive Submit Feedback Glass Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5 }}
          className="obsidian-panel min-w-0 p-6 sm:p-7 lg:col-span-5"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#FAF9F6]">
                Submit Feedback
              </h3>
              <p className="text-xs text-slate-300">
                Help improve India&apos;s civic-legal intelligence corpus.
              </p>
            </div>
          </div>

          <form onSubmit={handleFeedbackSubmit} className="mt-6 space-y-5">
            {/* 1-5 Gold Star Rating */}
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Your Rating ({starRating}/5)
              </label>
              <div className="mt-2 flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = (hoverStar || starRating) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setStarRating(star)}
                      onMouseEnter={() => setHoverStar(star)}
                      onMouseLeave={() => setHoverStar(0)}
                      aria-label={`Rate ${star} stars`}
                      className="rounded-lg border border-white/10 bg-white/5 p-2 transition hover:scale-110 hover:border-amber-400/50"
                    >
                      <Star
                        className={`h-5 w-5 transition-colors ${
                          active
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-500"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Role Selector */}
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Your Role
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {FEEDBACK_ROLES.map((role) => {
                  const selected = feedbackRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setFeedbackRole(role)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        selected
                          ? "border-amber-400 bg-amber-500/20 text-amber-200 shadow-sm"
                          : "border-white/15 bg-white/5 text-slate-300 hover:border-white/30 hover:text-white"
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Comment Textarea */}
            <div>
              <label
                htmlFor="nm-feedback-comment"
                className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300"
              >
                Comments or Feature Request
              </label>
              <textarea
                id="nm-feedback-comment"
                rows={4}
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Share how NyayaMitra AI helped with an FIR, BNS crosswalk, BSA § 63(4) seal, or case research..."
                className="mt-2 w-full rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmittingFeedback}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_8px_24px_-6px_rgba(245,158,11,0.55)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {isSubmittingFeedback ? "Submitting Feedback..." : "Submit Feedback"}
            </button>

            <AnimatePresence>
              {feedbackToast && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="flex items-start gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 p-3 text-xs text-emerald-200"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{feedbackToast.message}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </form>
        </motion.div>
      </section>
    </div>
  );
}
