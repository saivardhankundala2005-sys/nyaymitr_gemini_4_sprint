"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getTranslations,
  LanguageCode,
  ModelId,
  TranslationDictionary,
} from "@/lib/i18n";

const STORAGE_KEYS = {
  LANGUAGE: "nyayamitra_language",
  MODEL: "nyayamitra_model",
  USER_ID: "nyayamitra_user_id",
  BYOK: "nyayamitra_byok_gemini_key",
  PERSONA_MODE: "nyayamitra_persona_mode",
} as const;

export type PersonaMode = "citizen" | "advocate";

export interface AppContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  model: ModelId;
  setModel: (model: ModelId) => void;
  personaMode: PersonaMode;
  setPersonaMode: (mode: PersonaMode) => void;
  byokKey: string;
  setByokKey: (key: string) => void;
  clearByokKey: () => void;
  userId: string;
  t: TranslationDictionary;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function generateGuestUserId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `guest-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `guest-${Math.random().toString(36).slice(2, 12)}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>("en");
  const [model, setModelState] = useState<ModelId>("gemini-helium");
  const [personaMode, setPersonaModeState] = useState<PersonaMode>("citizen");
  const [byokKey, setByokKeyState] = useState<string>("");
  const [userId, setUserId] = useState<string>("guest-demo");
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  // Hydrate persisted client preferences safely after mount
  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(STORAGE_KEYS.LANGUAGE);
      if (
        savedLang === "en" ||
        savedLang === "hi" ||
        savedLang === "te" ||
        savedLang === "ta"
      ) {
        setLanguageState(savedLang);
      }

      const savedModel = window.localStorage.getItem(STORAGE_KEYS.MODEL);
      if (savedModel === "gemini-helium" || savedModel === "gemini-4-neon") {
        setModelState(savedModel);
      }

      const savedPersona = window.localStorage.getItem(STORAGE_KEYS.PERSONA_MODE);
      if (savedPersona === "citizen" || savedPersona === "advocate") {
        setPersonaModeState(savedPersona);
      }

      let savedUserId = window.localStorage.getItem(STORAGE_KEYS.USER_ID);
      if (!savedUserId) {
        savedUserId = generateGuestUserId();
        window.localStorage.setItem(STORAGE_KEYS.USER_ID, savedUserId);
      }
      setUserId(savedUserId);

      const savedByok = window.sessionStorage.getItem(STORAGE_KEYS.BYOK);
      if (savedByok) {
        setByokKeyState(savedByok);
      }
    } catch {
      // Ignore storage access errors in restricted browsing contexts
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = language;
    }
  }, [language]);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEYS.LANGUAGE, lang);
    } catch {
      // noop
    }
  }, []);

  const setModel = useCallback((nextModel: ModelId) => {
    setModelState(nextModel);
    try {
      window.localStorage.setItem(STORAGE_KEYS.MODEL, nextModel);
    } catch {
      // noop
    }
  }, []);

  const setPersonaMode = useCallback((nextMode: PersonaMode) => {
    setPersonaModeState(nextMode);
    try {
      window.localStorage.setItem(STORAGE_KEYS.PERSONA_MODE, nextMode);
    } catch {
      // noop
    }
  }, []);

  const setByokKey = useCallback((key: string) => {
    const trimmed = key.trim();
    setByokKeyState(trimmed);
    try {
      if (trimmed) {
        window.sessionStorage.setItem(STORAGE_KEYS.BYOK, trimmed);
      } else {
        window.sessionStorage.removeItem(STORAGE_KEYS.BYOK);
      }
    } catch {
      // noop
    }
  }, []);

  const clearByokKey = useCallback(() => {
    setByokKeyState("");
    try {
      window.sessionStorage.removeItem(STORAGE_KEYS.BYOK);
    } catch {
      // noop
    }
  }, []);

  const openSettings = useCallback(() => setIsSettingsOpen(true), []);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  const t = useMemo(() => getTranslations(language), [language]);

  const value = useMemo<AppContextValue>(
    () => ({
      language,
      setLanguage,
      model,
      setModel,
      personaMode,
      setPersonaMode,
      byokKey,
      setByokKey,
      clearByokKey,
      userId,
      t,
      isSettingsOpen,
      openSettings,
      closeSettings,
    }),
    [
      language,
      setLanguage,
      model,
      setModel,
      personaMode,
      setPersonaMode,
      byokKey,
      setByokKey,
      clearByokKey,
      userId,
      t,
      isSettingsOpen,
      openSettings,
      closeSettings,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return ctx;
}
