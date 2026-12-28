"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Briefcase,
  Cpu,
  FileSearch,
  Gavel,
  Menu,
  MessageSquareText,
  Radar,
  Scale,
  Settings,
  User,
  Wrench,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { LANGUAGES } from "@/lib/i18n";

export function Navbar() {
  const pathname = usePathname();
  const {
    language,
    setLanguage,
    model,
    personaMode,
    setPersonaMode,
    byokKey,
    t,
    openSettings,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: "/chat", label: t.nav.ask, icon: MessageSquareText },
    { href: "/fir", label: t.nav.fir, icon: FileSearch },
    { href: "/toolkit", label: t.nav.toolkit, icon: Wrench },
    { href: "/predict", label: t.nav.predict, icon: Gavel },
    { href: "/tracker", label: t.nav.tracker, icon: Radar },
    { href: "/cases", label: t.nav.cases, icon: Briefcase },
  ];

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/10 bg-[#070B14]/[0.92] text-white backdrop-blur-xl shadow-[0_10px_34px_-14px_rgba(7,11,20,0.75)]">
      {/* Editorial civic gold-to-emerald hairline */}
      <div className="h-[2px] w-full bg-gradient-to-r from-[#D97706] via-amber-400/90 to-[#10B981]" />

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-5 lg:px-6">
        {/* Brand */}
        <div className="flex shrink-0 items-center">
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/20 via-amber-500/10 to-transparent ring-1 ring-amber-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-transform duration-200 group-hover:scale-105">
              <Scale className="h-[17px] w-[17px] text-amber-400" aria-hidden="true" />
            </div>
            <span className="font-display whitespace-nowrap text-base font-semibold leading-none tracking-tight text-white xl:text-lg">
              {t.brandName}
            </span>
          </Link>
        </div>

        {/* Desktop Navigation Rail */}
        <nav
          aria-label="Primary navigation"
          className="hidden shrink-0 items-center gap-0.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 lg:flex"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all duration-200 xl:text-sm ${
                  active
                    ? "bg-white/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_20px_-6px_rgba(245,158,11,0.45)]"
                    : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                    active ? "text-amber-400" : "text-slate-400"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 -bottom-[5px] h-[2px] rounded-full bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_8px_rgba(251,191,36,0.85)]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1.5 xl:gap-2">
          {/* Citizen ⇄ Advocate Dual-Mode Pill Toggle */}
          <div
            role="group"
            aria-label="Persona mode"
            className="hidden shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5 md:inline-flex"
          >
            <button
              type="button"
              onClick={() => setPersonaMode("citizen")}
              aria-pressed={personaMode === "citizen"}
              title={t.nav.citizenMode}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold transition-all duration-150 xl:px-2.5 ${
                personaMode === "citizen"
                  ? "bg-gradient-to-b from-emerald-400 to-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.45)]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <User className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{t.nav.citizenMode}</span>
            </button>
            <button
              type="button"
              onClick={() => setPersonaMode("advocate")}
              aria-pressed={personaMode === "advocate"}
              title={`${t.nav.advocateMode} Pro`}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold transition-all duration-150 xl:px-2.5 ${
                personaMode === "advocate"
                  ? "bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Scale className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{t.nav.advocateMode}</span>
            </button>
          </div>

          {/* Segmented Pill Language Switcher (EN | हिं | తె | த) */}
          <div
            role="group"
            aria-label={t.settings.languageLabel}
            className="hidden shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5 sm:inline-flex"
          >
            {LANGUAGES.map((lang) => {
              const selected = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  title={lang.nativeLabel}
                  aria-pressed={selected}
                  className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold transition-all duration-150 xl:px-2.5 ${
                    selected
                      ? "bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.4)]"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {lang.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Model indicator pill (opens settings) */}
          <button
            type="button"
            onClick={openSettings}
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-amber-400/40 hover:bg-white/[0.08] hover:text-white 2xl:inline-flex"
            title={t.actions.settings}
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
            </span>
            <Cpu className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span className="font-mono text-[11px] tracking-tight">
              {model === "gemini-4-neon" ? "4 Neon" : "Helium"}
            </span>
            {byokKey && (
              <span
                className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/30"
                title={t.settings.byokActive}
              >
                BYOK
              </span>
            )}
          </button>

          {/* Settings Button */}
          <button
            type="button"
            onClick={openSettings}
            aria-label={t.actions.settings}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-200 transition-all hover:border-amber-400/50 hover:bg-white/10 hover:text-amber-300"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10 lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#070B14]/[0.98] px-4 pb-4 pt-3 backdrop-blur-xl lg:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-white/10 text-white ring-1 ring-amber-400/40"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${active ? "text-amber-400" : "text-slate-400"}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Mobile Citizen ⇄ Advocate Dual-Mode Toggle */}
          <div
            role="group"
            aria-label="Persona mode"
            className="mt-3 flex items-center gap-1.5 border-t border-white/10 pt-3 md:hidden"
          >
            <button
              type="button"
              onClick={() => setPersonaMode("citizen")}
              aria-pressed={personaMode === "citizen"}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-semibold transition ${
                personaMode === "citizen"
                  ? "bg-gradient-to-b from-emerald-400 to-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.35)]"
                  : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
              }`}
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.nav.citizenMode}</span>
            </button>
            <button
              type="button"
              onClick={() => setPersonaMode("advocate")}
              aria-pressed={personaMode === "advocate"}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-semibold transition ${
                personaMode === "advocate"
                  ? "bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.35)]"
                  : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
              }`}
            >
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.nav.advocateMode}</span>
            </button>
          </div>

          {/* Mobile Segmented Language Switcher */}
          <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-white/10 pt-3 sm:hidden">
            {LANGUAGES.map((lang) => {
              const selected = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  className={`flex-1 rounded-full py-1.5 text-center text-xs font-semibold transition ${
                    selected
                      ? "bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950"
                      : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {lang.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
