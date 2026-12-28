"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  LANGUAGES,
  LanguageCode,
  MODEL_OPTIONS,
  ModelId,
} from "@/lib/i18n";

export function SettingsModal() {
  const {
    language,
    setLanguage,
    model,
    setModel,
    byokKey,
    setByokKey,
    clearByokKey,
    userId,
    t,
    isSettingsOpen,
    closeSettings,
  } = useApp();

  const [draftLang, setDraftLang] = useState<LanguageCode>(language);
  const [draftModel, setDraftModel] = useState<ModelId>(model);
  const [draftKey, setDraftKey] = useState<string>(byokKey);
  const [showKey, setShowKey] = useState<boolean>(false);

  useEffect(() => {
    if (isSettingsOpen) {
      setDraftLang(language);
      setDraftModel(model);
      setDraftKey(byokKey);
      setShowKey(false);
    }
  }, [isSettingsOpen, language, model, byokKey]);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSettings();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSettingsOpen, closeSettings]);

  if (!isSettingsOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setLanguage(draftLang);
    setModel(draftModel);
    setByokKey(draftKey);
    closeSettings();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050810]/75 p-4 backdrop-blur-md animate-fade-up"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSettings();
      }}
    >
      <div className="obsidian-panel w-full max-w-xl border-white/15 bg-[#0B1120]/95 shadow-[0_32px_90px_-16px_rgba(0,0,0,0.85)]">
        {/* Top gold-emerald hairline */}
        <div className="h-[2px] w-full bg-gradient-to-r from-amber-500 via-amber-300 to-emerald-400" />

        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/10 px-6 py-5">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2
                id="settings-modal-title"
                className="font-display text-xl font-semibold tracking-tight text-white"
              >
                {t.settings.title}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">{t.settings.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={closeSettings}
            aria-label={t.actions.close}
            className="rounded-full border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="space-y-5 p-6">
          {/* Language */}
          <div>
            <label className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Globe className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              {t.settings.languageLabel}
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {LANGUAGES.map((lang) => {
                const selected = draftLang === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setDraftLang(lang.code)}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all ${
                      selected
                        ? "border-amber-400/70 bg-amber-400/15 text-white shadow-[0_0_20px_-8px_rgba(251,191,36,0.6)]"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <span className="text-sm font-semibold">
                      {lang.nativeLabel}
                    </span>
                    <span
                      className={`mt-0.5 font-mono text-[10px] ${
                        selected ? "text-amber-300" : "text-slate-400"
                      }`}
                    >
                      {lang.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model Cards */}
          <div>
            <label className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Cpu className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              {t.settings.modelLabel}
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {MODEL_OPTIONS.map((opt) => {
                const selected = draftModel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraftModel(opt.id)}
                    className={`group relative rounded-xl border p-3.5 text-left transition-all ${
                      selected
                        ? "border-amber-400/70 bg-gradient-to-br from-amber-400/15 via-amber-500/5 to-transparent shadow-[0_0_24px_-10px_rgba(251,191,36,0.55)]"
                        : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">
                        {opt.label}
                      </span>
                      {selected ? (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="h-3.5 w-3.5 rounded-full border border-white/20" />
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {opt.description}
                    </p>
                    <code className="mt-2 inline-block rounded-md border border-white/10 bg-black/40 px-2 py-0.5 font-mono text-[10.5px] text-amber-300/90">
                      {opt.id}
                    </code>
                  </button>
                );
              })}
            </div>
          </div>

          {/* BYOK Gemini API Key */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="byok-key-input"
                className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                <KeyRound
                  className="h-3.5 w-3.5 text-amber-400"
                  aria-hidden="true"
                />
                {t.settings.byokLabel}
              </label>
              {byokKey && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {t.settings.byokActive}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  id="byok-key-input"
                  type={showKey ? "text" : "password"}
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder={t.settings.byokPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-white/15 bg-black/40 py-2.5 pl-3.5 pr-10 font-mono text-xs text-white placeholder:font-sans placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none focus:ring-2 focus:ring-amber-400/20"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-white"
                >
                  {showKey ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {draftKey && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftKey("");
                    clearByokKey();
                  }}
                  title={t.actions.clear}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-400 transition hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              {t.settings.byokHint}
            </p>
          </div>

          {/* Demo Workspace ID */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <UserCheck
                  className="h-3.5 w-3.5 text-emerald-400"
                  aria-hidden="true"
                />
                {t.settings.userIdLabel}
              </span>
              <code className="rounded-md border border-white/10 bg-black/40 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                {userId}
              </code>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {t.settings.userIdHint}
            </p>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={closeSettings}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
            >
              {t.actions.cancel}
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 shadow-[0_0_24px_-6px_rgba(245,158,11,0.75)] transition hover:from-amber-300 hover:to-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              {t.actions.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
