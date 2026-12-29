"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Columns3,
  Copy,
  ExternalLink,
  FileSearch,
  FileSignature,
  Fingerprint,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  HandHeart,
  Landmark,
  Loader2,
  MessageSquare,
  Mic,
  PanelLeft,
  PanelRight,
  PhoneCall,
  Plus,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  CitationItem,
  ClarifyingQuestion,
  StreamChatRequest,
  speakText,
  streamChat,
} from "@/lib/api";
import { LiveVoiceCopilot } from "@/components/LiveVoiceCopilot";
import { RegimeTimeMachine } from "@/components/RegimeTimeMachine";
import { VerificationTrace } from "@/components/VerificationTrace";
import { SpotlightScenarioGrid } from "@/components/SpotlightScenarioGrid";
import { MarkdownAnswer } from "@/components/MarkdownAnswer";

interface GuardrailMeta {
  status: "ALLOWED" | "ESCALATED" | "BLOCKED" | string;
  reason?: string;
  category?: string;
  helplines?: Array<{ name: string; number: string; note?: string }>;
}

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: CitationItem[];
  confidence?: {
    label: "High" | "Medium" | "Low";
    score: number;
  };
  regime?: string;
  guardrails?: GuardrailMeta;
  clarifying_questions?: ClarifyingQuestion[];
  clarificationDismissed?: boolean;
  timestamp: string;
}

interface ChatSession {
  id: string;
  title: string;
  folder: string;
  updatedAt: string;
  offenseDate: string;
  interactionId?: string;
  messages: UiMessage[];
}

type RightTab = "sources" | "voice" | "tools";

const SESSIONS_STORAGE_KEY = "nyayamitra_chat_sessions_v1";
const FOLDERS_STORAGE_KEY = "nyayamitra_chat_folders_v1";
const LEFT_WIDTH_STORAGE_KEY = "nyayamitra_chat_left_width_v1";
const RIGHT_WIDTH_STORAGE_KEY = "nyayamitra_chat_right_width_v1";
const DEFAULT_LEFT_WIDTH = 248;
const MIN_LEFT_WIDTH = 180;
const MAX_LEFT_WIDTH = 380;
const DEFAULT_RIGHT_WIDTH = 320;
const MIN_RIGHT_WIDTH = 250;
const MAX_RIGHT_WIDTH = 480;
const DEFAULT_FOLDERS = [
  "All Chats",
  "FIR & Criminal",
  "Cheque & Civil",
  "Consumer & RTI",
];
const CUTOFF_DATE = "2024-07-01";

const DEFAULT_HELPLINES = [
  { name: "National Emergency", number: "112", note: "Police / Fire / Medical" },
  { name: "Women Helpline", number: "181", note: "24x7 Domestic Abuse & Safety" },
  { name: "Cyber Crime Portal", number: "1930", note: "Financial & Online Fraud" },
  { name: "NALSA Free Legal Aid", number: "15100", note: "Free Advocate & Mediation" },
];

const TOOLKIT_CARDS = [
  {
    label: "Legal Notice & Petition Drafter",
    desc: "Generate court-ready NI § 138 notices, RTI applications & consumer complaints.",
    href: "/toolkit?tab=drafter",
    icon: FileSignature,
    accent: "text-amber-600 bg-amber-50 border-amber-200/80",
  },
  {
    label: "BSA § 63 Digital Evidence",
    desc: "SHA-256 hash sealing & Schedule certificate for WhatsApp, emails & call logs.",
    href: "/toolkit?tab=bsa63",
    icon: Fingerprint,
    accent: "text-emerald-600 bg-emerald-50 border-emerald-200/80",
  },
  {
    label: "NyayaClock Deadlines",
    desc: "Compute statutory limitation dates & condonation windows under Indian law.",
    href: "/toolkit?tab=clock",
    icon: Clock,
    accent: "text-sky-600 bg-sky-50 border-sky-200/80",
  },
  {
    label: "Contract & Rent Risk Scanner",
    desc: "Detect unfair clauses, lock-in traps & void terms under Indian Contract Act.",
    href: "/toolkit?tab=contract",
    icon: FileSearch,
    accent: "text-indigo-600 bg-indigo-50 border-indigo-200/80",
  },
  {
    label: "NALSA Free Legal Aid Check",
    desc: "Verify eligibility under Legal Services Authorities Act § 12 for free counsel.",
    href: "/toolkit?tab=nalsa",
    icon: HandHeart,
    accent: "text-rose-600 bg-rose-50 border-rose-200/80",
  },
  {
    label: "SC Precedent Comparator",
    desc: "Side-by-side ratio decidendi & constitutional bench comparison across 43k cases.",
    href: "/predict#compare",
    icon: Columns3,
    accent: "text-slate-800 bg-slate-100 border-slate-200",
  },
];

function getStringField(item: CitationItem, ...keys: string[]): string {
  for (const key of keys) {
    const val = item[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return "";
}

function buildIndiaCodeUrl(citation: CitationItem): string {
  const explicitUrl = getStringField(citation, "url", "india_code_url");
  if (explicitUrl && explicitUrl.includes("indiacode.nic.in")) {
    return explicitUrl;
  }
  const act = getStringField(citation, "act", "source");
  const section = getStringField(citation, "section", "tag");
  const query = encodeURIComponent([act, section].filter(Boolean).join(" "));
  return `https://www.indiacode.nic.in/handle/123456789/1362/simple-search?query=${query || "Bharatiya+Nyaya+Sanhita"}`;
}

function buildEscrUrl(citation: CitationItem): string {
  const explicitUrl = getStringField(citation, "escr_url", "url");
  if (explicitUrl && explicitUrl.includes("sci.gov.in")) {
    return explicitUrl;
  }
  return "https://digiscr.sci.gov.in/";
}

function getRegimeBadge(offenseDate: string) {
  if (!offenseDate || offenseDate.length < 10) {
    return {
      short: "Dual-Regime IPC ⇄ BNS",
      classes: "border-amber-200 bg-amber-50 text-amber-800",
      dot: "bg-amber-500",
    };
  }
  if (offenseDate < CUTOFF_DATE) {
    return {
      short: `IPC/CrPC · ${offenseDate}`,
      classes: "border-amber-300 bg-amber-50 text-amber-900",
      dot: "bg-amber-500",
    };
  }
  return {
    short: `BNS/BNSS · ${offenseDate}`,
    classes: "border-emerald-300 bg-emerald-50 text-emerald-900",
    dot: "bg-emerald-500",
  };
}

function parseConfidenceFromMeta(
  meta: Record<string, unknown>,
  citations: CitationItem[]
): { label: "High" | "Medium" | "Low"; score: number } {
  const conf = meta.confidence as Record<string, unknown> | undefined;
  if (conf && typeof conf === "object") {
    const rawScore =
      typeof conf.score === "number" ? Math.round(conf.score) : 82;
    const rawLabel = String(conf.label ?? "");
    const label: "High" | "Medium" | "Low" =
      rawLabel === "High" || rawLabel === "Medium" || rawLabel === "Low"
        ? rawLabel
        : rawScore >= 75
          ? "High"
          : rawScore >= 45
            ? "Medium"
            : "Low";
    return { label, score: Math.max(0, Math.min(100, rawScore)) };
  }
  const verifiedCount = citations.filter((c) => c.verified !== false).length;
  if (verifiedCount >= 2) return { label: "High", score: 88 };
  if (verifiedCount === 1) return { label: "Medium", score: 72 };
  return { label: "Medium", score: 65 };
}

function parseGuardrailsFromMeta(
  meta: Record<string, unknown>
): GuardrailMeta | undefined {
  const raw = meta.guardrails as Record<string, unknown> | undefined;
  if (!raw || typeof raw !== "object") return undefined;
  const status = typeof raw.status === "string" ? raw.status.toUpperCase() : "";
  if (!status) return undefined;
  const helplines = Array.isArray(raw.helplines)
    ? (raw.helplines as Array<{ name: string; number: string; note?: string }>)
    : undefined;
  return {
    status,
    reason: typeof raw.reason === "string" ? raw.reason : undefined,
    category: typeof raw.category === "string" ? raw.category : undefined,
    helplines,
  };
}

function formatRelativeTime(iso: string): string {
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(iso).toLocaleDateString([], {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

function stripClarifyMarker(text: string): string {
  const markerIdx = text.indexOf("<!--CLARIFY_JSON");
  if (markerIdx !== -1) {
    return text.slice(0, markerIdx).trimEnd();
  }
  const partialMatch = text.match(
    /<!--(?:C(?:L(?:A(?:R(?:I(?:F(?:Y(?:_(?:J(?:S(?:O(?:N(?:--(?:>)?)?)?)?)?)?)?)?)?)?)?)?)?)?$/
  );
  if (partialMatch && partialMatch.index !== undefined) {
    return text.slice(0, partialMatch.index).trimEnd();
  }
  return text;
}

function parseClarifyingQuestionsFromMeta(
  meta: Record<string, unknown>
): ClarifyingQuestion[] | undefined {
  const raw = meta.clarifying_questions;
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const parsed: ClarifyingQuestion[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const question =
      typeof rec.question === "string" ? rec.question.trim() : "";
    if (!question) continue;
    const id =
      typeof rec.id === "string" && rec.id.trim()
        ? rec.id.trim()
        : `q-${i + 1}`;
    const placeholder =
      typeof rec.placeholder === "string" && rec.placeholder.trim()
        ? rec.placeholder.trim()
        : undefined;
    const quick_options = Array.isArray(rec.quick_options)
      ? rec.quick_options
          .filter((opt): opt is string => typeof opt === "string" && opt.trim().length > 0)
          .map((opt) => opt.trim())
      : undefined;
    parsed.push({ id, question, placeholder, quick_options });
  }
  return parsed.length > 0 ? parsed : undefined;
}

function cleanTextForCopy(text: string): string {
  return stripClarifyMarker(text)
    .replace(
      /\s*\[(?:\s*(?:SOURCE|SC|BARE_ACT|ACT|STATUTE|CIT|REF|DOC|CASE)[\s_-]*\d+\s*(?:,\s*(?:SOURCE|SC|BARE_ACT|ACT|STATUTE|CIT|REF|DOC|CASE)[\s_-]*\d+\s*)*|\s*\d+\s*(?:,\s*\d+\s*)*)\]/gi,
      ""
    )
    .replace(/\*\*/g, "")
    .replace(/^#{1,4}\s+/gm, "")
    .trim();
}

function createEmptySession(folder = "All Chats"): ChatSession {
  return {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: "New Legal Consultation",
    folder: folder === "All Chats" ? "FIR & Criminal" : folder,
    updatedAt: new Date().toISOString(),
    offenseDate: "",
    messages: [],
  };
}

export default function AskCopilotPage() {
  const { t, model, language, personaMode, byokKey, userId } = useApp();

  // Persistent sessions & folders
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [folders, setFolders] = useState<string[]>(DEFAULT_FOLDERS);
  const [activeFolder, setActiveFolder] = useState<string>("All Chats");
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);

  // Inline new-folder state
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [movingSessionId, setMovingSessionId] = useState<string | null>(null);

  // Active chat state
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [activeCaseId, setActiveCaseId] = useState<string | undefined>(undefined);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");

  // 3-column layout state
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState<number>(DEFAULT_LEFT_WIDTH);
  const [rightWidth, setRightWidth] = useState<number>(DEFAULT_RIGHT_WIDTH);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>("sources");
  const draggingSideRef = useRef<"left" | "right" | null>(null);
  const dragStartXRef = useRef<number>(0);
  const dragStartWidthRef = useRef<number>(0);

  // Active sources inspector state
  const [selectedSourceMsgId, setSelectedSourceMsgId] = useState<string | null>(null);
  const [expandedSourceIdx, setExpandedSourceIdx] = useState<number | null>(0);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [copiedCitIdx, setCopiedCitIdx] = useState<number | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [clarifyAnswers, setClarifyAnswers] = useState<Record<string, string>>({});

  // Refs for smart auto-scroll, auto-growing textarea, audio, abort
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const speakAudioRef = useRef<HTMLAudioElement | null>(null);

  // Hydrate sessions & folders from localStorage + read URL query params
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedFolders = window.localStorage.getItem(FOLDERS_STORAGE_KEY);
      if (savedFolders) {
        const parsed = JSON.parse(savedFolders);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const merged = Array.from(new Set([...DEFAULT_FOLDERS, ...parsed]));
          setFolders(merged);
        }
      }
      const savedSessions = window.localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (savedSessions) {
        const parsed = JSON.parse(savedSessions) as ChatSession[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions(parsed);
          const latest = parsed[0];
          setActiveSessionId(latest.id);
          setMessages(latest.messages ?? []);
          setIncidentDate(latest.offenseDate ?? "");
        } else {
          const fresh = createEmptySession();
          setSessions([fresh]);
          setActiveSessionId(fresh.id);
        }
      } else {
        const fresh = createEmptySession();
        setSessions([fresh]);
        setActiveSessionId(fresh.id);
      }
    } catch {
      const fresh = createEmptySession();
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
    }

    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    const cid = params.get("case_id");
    if (q) setInput(q);
    if (cid) setActiveCaseId(cid);

    try {
      const savedLeft = Number(window.localStorage.getItem(LEFT_WIDTH_STORAGE_KEY));
      if (!Number.isNaN(savedLeft) && savedLeft >= MIN_LEFT_WIDTH && savedLeft <= MAX_LEFT_WIDTH) {
        setLeftWidth(savedLeft);
      }
      const savedRight = Number(window.localStorage.getItem(RIGHT_WIDTH_STORAGE_KEY));
      if (!Number.isNaN(savedRight) && savedRight >= MIN_RIGHT_WIDTH && savedRight <= MAX_RIGHT_WIDTH) {
        setRightWidth(savedRight);
      }
    } catch {
      // ignore
    }

    setHydrated(true);
  }, []);

  // Persist panel widths
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(LEFT_WIDTH_STORAGE_KEY, String(leftWidth));
    } catch {
      // ignore
    }
  }, [leftWidth, hydrated]);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(RIGHT_WIDTH_STORAGE_KEY, String(rightWidth));
    } catch {
      // ignore
    }
  }, [rightWidth, hydrated]);

  // Draggable resize listeners
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const side = draggingSideRef.current;
      if (!side) return;
      const delta = e.clientX - dragStartXRef.current;
      if (side === "left") {
        const next = Math.max(
          MIN_LEFT_WIDTH,
          Math.min(MAX_LEFT_WIDTH, dragStartWidthRef.current + delta)
        );
        setLeftWidth(next);
      } else {
        const next = Math.max(
          MIN_RIGHT_WIDTH,
          Math.min(MAX_RIGHT_WIDTH, dragStartWidthRef.current - delta)
        );
        setRightWidth(next);
      }
    };

    const handleMouseUp = () => {
      if (!draggingSideRef.current) return;
      draggingSideRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, []);

  const startResize = useCallback(
    (side: "left" | "right", e: React.MouseEvent) => {
      e.preventDefault();
      draggingSideRef.current = side;
      dragStartXRef.current = e.clientX;
      dragStartWidthRef.current = side === "left" ? leftWidth : rightWidth;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [leftWidth, rightWidth]
  );

  // Persist sessions to localStorage whenever they change
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        SESSIONS_STORAGE_KEY,
        JSON.stringify(sessions.slice(0, 40))
      );
    } catch {
      // ignore storage quota errors
    }
  }, [sessions, hydrated]);

  // Persist custom folders
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    } catch {
      // ignore
    }
  }, [folders, hydrated]);

  // Sync active messages & offenseDate back into active session record
  useEffect(() => {
    if (!hydrated || !activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSessionId) return s;
        const firstUser = messages.find((m) => m.role === "user");
        const autoTitle = firstUser
          ? firstUser.content.slice(0, 48).trim() +
            (firstUser.content.length > 48 ? "…" : "")
          : s.title;
        return {
          ...s,
          title:
            s.title === "New Legal Consultation" && firstUser
              ? autoTitle
              : s.title,
          offenseDate: incidentDate,
          messages,
          updatedAt:
            messages.length !== s.messages.length
              ? new Date().toISOString()
              : s.updatedAt,
        };
      })
    );
  }, [messages, incidentDate, activeSessionId, hydrated]);

  // Auto-grow composer textarea height smoothly on every input change
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.max(48, Math.min(el.scrollHeight, 200));
    el.style.height = `${nextHeight}px`;
  }, [input]);

  // Smart auto-scroll: only scroll to bottom when user is near the bottom
  const handleViewportScroll = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !isNearBottomRef.current) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: isStreaming ? "auto" : "smooth",
    });
  }, [messages, isStreaming]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      speakAudioRef.current?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId),
    [sessions, activeSessionId]
  );

  const visibleSessions = useMemo(() => {
    const list =
      activeFolder === "All Chats"
        ? sessions
        : sessions.filter((s) => s.folder === activeFolder);
    return [...list].sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [sessions, activeFolder]);

  const regimeBadge = useMemo(
    () => getRegimeBadge(incidentDate),
    [incidentDate]
  );

  const lastAssistantReply = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant" && messages[i].content.trim()) {
        return cleanTextForCopy(messages[i].content);
      }
    }
    return "";
  }, [messages]);

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return null;
  }, [messages]);

  // Active citations for Right Panel Sources tab
  const activeSourceMessage = useMemo(() => {
    if (selectedSourceMsgId) {
      const found = messages.find((m) => m.id === selectedSourceMsgId);
      if (found) return found;
    }
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant" && messages[i].citations.length > 0) {
        return messages[i];
      }
    }
    return null;
  }, [messages, selectedSourceMsgId]);

  const activeCitations = activeSourceMessage?.citations ?? [];

  // Session management handlers
  const handleNewChat = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setErrorBanner("");
    setConversationId(undefined);
    setSelectedSourceMsgId(null);

    const fresh = createEmptySession(activeFolder);
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setMessages([]);
    setIncidentDate("");
    setMobileLeftOpen(false);
  };

  const handleSelectSession = (session: ChatSession) => {
    if (session.id === activeSessionId) {
      setMobileLeftOpen(false);
      return;
    }
    abortRef.current?.abort();
    setIsStreaming(false);
    setErrorBanner("");
    setConversationId(undefined);
    setActiveSessionId(session.id);
    setMessages(session.messages ?? []);
    setIncidentDate(session.offenseDate ?? "");
    setSelectedSourceMsgId(null);
    setExpandedSourceIdx(0);
    setMobileLeftOpen(false);
  };

  const handleDeleteSession = (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = createEmptySession(activeFolder);
        setActiveSessionId(fresh.id);
        setMessages([]);
        setIncidentDate("");
        return [fresh];
      }
      if (sessionId === activeSessionId) {
        const next = remaining[0];
        setActiveSessionId(next.id);
        setMessages(next.messages ?? []);
        setIncidentDate(next.offenseDate ?? "");
      }
      return remaining;
    });
  };

  const handleMoveSessionFolder = (sessionId: string, targetFolder: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, folder: targetFolder } : s))
    );
    setMovingSessionId(null);
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFolderName.trim();
    if (!cleaned) return;
    if (!folders.includes(cleaned)) {
      setFolders((prev) => [...prev, cleaned]);
    }
    setActiveFolder(cleaned);
    setNewFolderName("");
    setCreatingFolder(false);
  };

  const handleInjectCrosswalk = (snippet: string) => {
    setInput((prev) => {
      const trimmed = prev.trim();
      return trimmed ? `${trimmed} ${snippet}` : snippet;
    });
    textareaRef.current?.focus();
  };

  const handleOpenSources = (msgId: string) => {
    setSelectedSourceMsgId(msgId);
    setExpandedSourceIdx(0);
    setRightTab("sources");
    setRightOpen(true);
    setMobileRightOpen(true);
  };

  const handleCopyAnswer = async (msg: UiMessage) => {
    try {
      await navigator.clipboard.writeText(cleanTextForCopy(msg.content));
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSpeakAnswer = async (msg: UiMessage) => {
    if (speakingMsgId === msg.id) {
      speakAudioRef.current?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingMsgId(null);
      return;
    }

    speakAudioRef.current?.pause();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const clean = cleanTextForCopy(msg.content).slice(0, 1200);
    if (!clean) return;
    setSpeakingMsgId(msg.id);

    try {
      const blob = await speakText(
        { text: clean, language },
        { byokKey, userId }
      );
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      speakAudioRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setSpeakingMsgId(null);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        setSpeakingMsgId(null);
      };
      await audio.play();
    } catch {
      // Fallback to Web Speech API
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang =
          language === "hi"
            ? "hi-IN"
            : language === "te"
              ? "te-IN"
              : language === "ta"
                ? "ta-IN"
                : "en-IN";
        utter.onend = () => setSpeakingMsgId(null);
        utter.onerror = () => setSpeakingMsgId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingMsgId(null);
      }
    }
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleSend = async (
    overrideText?: string,
    overrideDate?: string,
    opts?: { skipClarification?: boolean }
  ) => {
    const promptText = (overrideText ?? input).trim();
    if (!promptText || isStreaming) return;

    const effectiveDate =
      overrideDate !== undefined ? overrideDate : incidentDate;
    if (overrideDate !== undefined) setIncidentDate(overrideDate);

    setErrorBanner("");
    if (!overrideText) setInput("");
    isNearBottomRef.current = true;

    const targetSessionId = activeSessionId;
    const previousInteractionId = activeSession?.interactionId;

    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const userMsg: UiMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: promptText,
      citations: [],
      timestamp: nowTime,
    };

    const assistantId = `a-${Date.now() + 1}`;
    const assistantPlaceholder: UiMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      citations: [],
      timestamp: nowTime,
    };

    const historyPayload = messages
      .filter((m) => m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({
        role: m.role,
        content: stripClarifyMarker(m.content),
      }));

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setIsStreaming(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let collectedCitations: CitationItem[] = [];
    let collectedMeta: Record<string, unknown> = {};

    const payload: StreamChatRequest = {
      message: promptText,
      history: historyPayload,
      language,
      model,
      persona_mode: personaMode,
      case_id: activeCaseId,
      conversation_id: conversationId,
      previous_interaction_id: previousInteractionId,
      skip_clarification: Boolean(opts?.skipClarification),
      mode: model === "gemini-4-neon" ? "deep" : "fast",
      use_web_search: useWebSearch,
      incident_date: effectiveDate || undefined,
      stream: true,
    };

    try {
      await streamChat(
        payload,
        {
          onToken: (token) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + token } : m
              )
            );
          },
          onCitations: (citations) => {
            collectedCitations = citations;
            setSelectedSourceMsgId(assistantId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, citations } : m
              )
            );
          },
          onMeta: (meta) => {
            collectedMeta = { ...collectedMeta, ...meta };
            if (typeof meta.conversation_id === "string") {
              setConversationId(meta.conversation_id);
            }
            if (
              typeof meta.interaction_id === "string" &&
              meta.interaction_id.trim()
            ) {
              const nextInteractionId = meta.interaction_id.trim();
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === targetSessionId
                    ? { ...s, interactionId: nextInteractionId }
                    : s
                )
              );
            }
            if (Array.isArray(meta.citations)) {
              collectedCitations = meta.citations as CitationItem[];
              setSelectedSourceMsgId(assistantId);
            }
            const conf = parseConfidenceFromMeta(
              collectedMeta,
              collectedCitations
            );
            const guardrails = parseGuardrailsFromMeta(collectedMeta);
            const clarifyingQuestions =
              parseClarifyingQuestionsFromMeta(collectedMeta);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      citations:
                        collectedCitations.length > 0
                          ? collectedCitations
                          : m.citations,
                      confidence: conf,
                      guardrails: guardrails ?? m.guardrails,
                      clarifying_questions:
                        clarifyingQuestions ?? m.clarifying_questions,
                      regime:
                        typeof meta.regime === "string"
                          ? meta.regime
                          : m.regime,
                    }
                  : m
              )
            );
          },
          onDone: () => {
            const conf = parseConfidenceFromMeta(
              collectedMeta,
              collectedCitations
            );
            const clarifyingQuestions =
              parseClarifyingQuestionsFromMeta(collectedMeta);
            if (
              typeof collectedMeta.interaction_id === "string" &&
              collectedMeta.interaction_id.trim()
            ) {
              const nextInteractionId = collectedMeta.interaction_id.trim();
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === targetSessionId
                    ? { ...s, interactionId: nextInteractionId }
                    : s
                )
              );
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: stripClarifyMarker(m.content),
                      citations:
                        m.citations.length > 0
                          ? m.citations
                          : collectedCitations,
                      confidence: m.confidence ?? conf,
                      clarifying_questions:
                        clarifyingQuestions ?? m.clarifying_questions,
                    }
                  : m
              )
            );
          },
          onError: (err) => {
            setErrorBanner(err.message);
          },
        },
        { byokKey, userId, signal: controller.signal }
      );
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        const msg =
          err instanceof Error ? err.message : t.common.errorGeneric;
        setErrorBanner(msg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content
              ? {
                  ...m,
                  content: `Unable to reach the NyayaMitra legal copilot backend (${msg}). Ensure the FastAPI server is running or configure a Gemini API key in Settings.`,
                }
              : m
          )
        );
      }
    } finally {
      setIsStreaming(false);
    }
  };

  const handleDismissClarification = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, clarificationDismissed: true } : m
      )
    );
  };

  const handleSubmitClarification = (msg: UiMessage) => {
    const questions = msg.clarifying_questions ?? [];
    const lines = questions
      .map((q) => {
        const answer = (clarifyAnswers[`${msg.id}:${q.id}`] ?? "").trim();
        return answer ? `- ${q.question}: ${answer}` : null;
      })
      .filter((line): line is string => Boolean(line));

    handleDismissClarification(msg.id);

    if (lines.length === 0) {
      void handleSend(
        "Please skip the clarifying questions and give me the complete step-by-step legal procedure covering the main scenarios.",
        undefined,
        { skipClarification: true }
      );
      return;
    }

    const formattedDetails = `Here are the additional details:\n${lines.join("\n")}`;
    void handleSend(formattedDetails);
  };

  const handleSkipClarification = (msgId: string) => {
    handleDismissClarification(msgId);
    void handleSend(
      "Please skip the clarifying questions and give me the complete step-by-step legal procedure covering the main scenarios.",
      undefined,
      { skipClarification: true }
    );
  };

  // Reusable Left Sidebar Content (used in desktop column & mobile drawer)
  const renderLeftSidebar = () => (
    <div className="flex h-full flex-col bg-[#070B14] text-slate-100">
      {/* Top Action */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 p-3">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-gradient-to-r from-amber-500/20 to-amber-400/10 px-3 py-2 text-xs font-bold text-amber-200 shadow-sm transition hover:border-amber-400/60 hover:bg-amber-500/25 hover:text-white"
        >
          <Plus className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <span>New Chat</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileLeftOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Folders Section */}
      <div className="border-b border-white/10 px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Folders
          </span>
          <button
            type="button"
            onClick={() => setCreatingFolder((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 transition hover:bg-white/10"
          >
            <FolderPlus className="h-3 w-3" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        {creatingFolder && (
          <form onSubmit={handleCreateFolder} className="mb-2 flex gap-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name…"
              autoFocus
              className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-2 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
            >
              Add
            </button>
          </form>
        )}

        <div className="space-y-0.5">
          {folders.map((folder) => {
            const count =
              folder === "All Chats"
                ? sessions.length
                : sessions.filter((s) => s.folder === folder).length;
            const isSelected = activeFolder === folder;
            return (
              <button
                key={folder}
                type="button"
                onClick={() => setActiveFolder(folder)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                  isSelected
                    ? "bg-white/12 text-white ring-1 ring-white/15"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-200"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Folder
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isSelected ? "text-amber-400" : "text-slate-500"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{folder}</span>
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* History Sessions List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2.5">
        <div className="mb-1.5 px-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
          History ({visibleSessions.length})
        </div>

        {visibleSessions.length === 0 ? (
          <p className="px-2 py-4 text-center text-[11px] text-slate-500">
            No sessions in {activeFolder}. Click New Chat to start.
          </p>
        ) : (
          <div className="space-y-1">
            {visibleSessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const isMoving = movingSessionId === session.id;
              return (
                <div
                  key={session.id}
                  onClick={() => handleSelectSession(session)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectSession(session);
                    }
                  }}
                  className={`group relative rounded-xl px-2.5 py-2 transition ${
                    isActive
                      ? "bg-white/12 text-white ring-1 ring-amber-400/30"
                      : "text-slate-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex min-w-0 items-start gap-2">
                      <MessageSquare
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          isActive ? "text-amber-400" : "text-slate-500"
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold leading-snug">
                          {session.title}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-slate-500">
                          <span>{formatRelativeTime(session.updatedAt)}</span>
                          <span>·</span>
                          <span className="truncate">{session.folder}</span>
                        </div>
                      </div>
                    </div>

                    {/* Hover Actions: Move Folder & Delete */}
                    <div
                      className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setMovingSessionId(isMoving ? null : session.id)
                        }
                        title="Move to folder"
                        className="rounded p-1 text-slate-400 hover:bg-white/15 hover:text-amber-300"
                      >
                        <FolderInput className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(session.id, e)}
                        title="Delete session"
                        className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Folder Move Picker */}
                  {isMoving && (
                    <div
                      className="mt-2 flex flex-wrap gap-1 border-t border-white/10 pt-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {folders
                        .filter((f) => f !== "All Chats")
                        .map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() =>
                              handleMoveSessionFolder(session.id, f)
                            }
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium transition ${
                              session.folder === f
                                ? "bg-amber-500 text-slate-950"
                                : "bg-white/10 text-slate-300 hover:bg-white/20"
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  // Reusable Right Panel Content (used in desktop column & mobile drawer)
  const renderRightPanel = () => (
    <div className="flex h-full flex-col bg-[#FAF9F6]">
      {/* Segmented Tabs Header */}
      <div className="flex items-center justify-between gap-1.5 border-b border-slate-200/90 bg-white px-2.5 py-2">
        <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setRightTab("sources")}
            className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              rightTab === "sources"
                ? "bg-white text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BookOpen className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            <span>Sources</span>
            {activeCitations.length > 0 && (
              <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 font-mono text-[9px] font-bold text-emerald-800">
                {activeCitations.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setRightTab("voice")}
            className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              rightTab === "voice"
                ? "bg-white text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Mic className="h-3 w-3 text-amber-600" aria-hidden="true" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => setRightTab("tools")}
            className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              rightTab === "tools"
                ? "bg-white text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Wrench className="h-3 w-3 text-slate-700" aria-hidden="true" />
            <span>Tools</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileRightOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close context panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {rightTab === "sources" && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Verified Authorities ({activeCitations.length})
              </span>
              {activeSourceMessage?.confidence && (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                  {activeSourceMessage.confidence.score}% Grounded
                </span>
              )}
            </div>

            {activeCitations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center">
                <BookOpen
                  className="mx-auto h-6 w-6 text-emerald-500/70"
                  aria-hidden="true"
                />
                <p className="mt-2.5 text-xs font-bold text-slate-800">
                  Sources
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Select View Sources on any answer to inspect statutes and
                  judgments.
                </p>
              </div>
            ) : (
              activeCitations.map((cit, idx) => {
                const act =
                  getStringField(cit, "act", "source") || "Indian Statute";
                const section = getStringField(cit, "section", "tag");
                const title =
                  getStringField(cit, "title") ||
                  [act, section].filter(Boolean).join(" — ") ||
                  `Authority ${idx + 1}`;
                const passage =
                  getStringField(
                    cit,
                    "snippet",
                    "excerpt",
                    "text",
                    "content"
                  ) ||
                  "Verified statutory authority indexed in NyayaMitra's Bare Act & Supreme Court corpus. Use the official links below to read the full gazette text.";
                const isExpanded = expandedSourceIdx === idx;
                const indiaCodeUrl = buildIndiaCodeUrl(cit);
                const escrUrl = buildEscrUrl(cit);

                return (
                  <div
                    key={`src-card-${idx}`}
                    className={`overflow-hidden rounded-xl border bg-white transition ${
                      isExpanded
                        ? "border-emerald-300 shadow-sm ring-1 ring-emerald-500/15"
                        : "border-slate-200/90 hover:border-slate-300"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSourceIdx(isExpanded ? null : idx)
                      }
                      className="flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <ShieldCheck
                            className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span className="truncate font-mono text-[11px] font-bold text-emerald-900">
                            {section || act}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs font-semibold text-slate-900">
                          {title}
                        </p>
                      </div>
                      <ChevronDown
                        className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                          isExpanded ? "rotate-180 text-emerald-600" : ""
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          className="border-t border-slate-100 bg-[#FAF9F6] px-3 py-2.5"
                        >
                          <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-slate-700">
                            {passage}
                          </p>

                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <a
                              href={indiaCodeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-900 transition hover:bg-emerald-100"
                            >
                              <Landmark className="h-3 w-3" />
                              <span>India Code</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>

                            <a
                              href={escrUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900 transition hover:bg-amber-100"
                            >
                              <Scale className="h-3 w-3" />
                              <span>SC e-SCR</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>

                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(
                                    `${title}\n${passage}`
                                  );
                                  setCopiedCitIdx(idx);
                                  window.setTimeout(
                                    () => setCopiedCitIdx(null),
                                    1600
                                  );
                                } catch {
                                  // ignore
                                }
                              }}
                              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
                            >
                              {copiedCitIdx === idx ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })
            )}
          </div>
        )}

        {rightTab === "voice" && (
          <div className="space-y-3">
            <LiveVoiceCopilot
              onTranscript={(spoken) => {
                setInput(spoken);
                void handleSend(spoken);
              }}
              lastAssistantReply={lastAssistantReply}
              isVerifyingExternal={isStreaming}
              onActivateVoice={() => setRightTab("voice")}
            />

            <RegimeTimeMachine
              offenseDate={incidentDate}
              onOffenseDateChange={setIncidentDate}
              onInjectCrosswalk={handleInjectCrosswalk}
              compact
            />
          </div>
        )}

        {rightTab === "tools" && (
          <div className="space-y-2">
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
              1-Click Legal Toolkit
            </div>
            {TOOLKIT_CARDS.map((tool) => {
              const Icon = tool.icon;
              return (
                <Link
                  key={tool.href}
                  href={tool.href}
                  className="group flex items-start gap-2.5 rounded-xl border border-slate-200/90 bg-white p-2.5 transition hover:border-amber-400 hover:shadow-sm"
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${tool.accent}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-bold text-slate-900 group-hover:text-amber-800">
                        {tool.label}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-amber-600" />
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                      {tool.desc}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative flex h-[calc(100vh-146px)] min-h-[520px] w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_16px_50px_rgba(7,11,20,0.08)]">
      {/* COLUMN 1: Desktop Collapsible & Resizable Left Sidebar */}
      {leftOpen && (
        <>
          <aside
            style={{ width: leftWidth }}
            className="hidden shrink-0 border-r border-slate-800/70 lg:block"
          >
            {renderLeftSidebar()}
          </aside>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize left sidebar"
            title="Drag to resize · Double-click to reset"
            onMouseDown={(e) => startResize("left", e)}
            onDoubleClick={() => setLeftWidth(DEFAULT_LEFT_WIDTH)}
            className="hidden w-1.5 shrink-0 cursor-col-resize select-none bg-transparent transition-colors hover:bg-amber-500/40 active:bg-amber-500/70 lg:block"
          />
        </>
      )}

      {/* Mobile Left Drawer Overlay */}
      <AnimatePresence>
        {mobileLeftOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileLeftOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="fixed inset-y-0 left-0 z-50 w-72 shadow-2xl lg:hidden"
            >
              {renderLeftSidebar()}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* COLUMN 2: Center Interaction Panel */}
      <section className="flex min-w-0 flex-1 flex-col bg-white/80">
        {/* Top Thin Bar (40px) */}
        <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-[#FAF9F6]/90 px-3 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-2">
            {/* Desktop Left Toggle */}
            <button
              type="button"
              onClick={() => setLeftOpen((v) => !v)}
              title={leftOpen ? "Collapse history sidebar" : "Expand history sidebar"}
              className="hidden rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 lg:inline-flex"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            {/* Mobile Left Toggle */}
            <button
              type="button"
              onClick={() => setMobileLeftOpen(true)}
              title="Open chat history"
              className="inline-flex rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 lg:hidden"
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            <h1 className="truncate text-xs font-bold text-slate-900">
              {activeSession?.title || "New Legal Consultation"}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Active Regime Lock Badge */}
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold sm:inline-flex ${regimeBadge.classes}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${regimeBadge.dot}`}
                aria-hidden="true"
              />
              <span>{regimeBadge.short}</span>
            </span>

            {/* Active Persona Badge */}
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
              <Sparkles className="h-2.5 w-2.5 text-amber-500" aria-hidden="true" />
              <span>{personaMode === "advocate" ? "Advocate Pro" : "Citizen"}</span>
            </span>

            {/* Desktop Right Toggle */}
            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              title={rightOpen ? "Collapse tools panel" : "Expand tools panel"}
              className="hidden rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 lg:inline-flex"
            >
              <PanelRight className="h-4 w-4" />
            </button>
            {/* Mobile Right Toggle */}
            <button
              type="button"
              onClick={() => setMobileRightOpen(true)}
              title="Open sources & tools"
              className="inline-flex rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 lg:hidden"
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Message Viewport (zero overlap with docked composer) */}
        <div
          ref={viewportRef}
          onScroll={handleViewportScroll}
          className="flex-1 overflow-y-auto px-4 py-6 sm:px-8"
        >
          <div className="mx-auto max-w-3xl">
            {messages.length === 0 ? (
              /* Clean Empty State Greeting + 6-Card SpotlightScenarioGrid */
              <div className="space-y-6 py-2">
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#070B14] text-amber-400 shadow-md ring-1 ring-amber-400/25">
                    <Scale className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                    How can NyayaMitra help with your legal query?
                  </h2>
                  <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-500 sm:text-sm">
                    Ask any Indian legal question in English, हिन्दी, తెలుగు, or தமிழ்.
                  </p>
                </div>

                <SpotlightScenarioGrid
                  language={language}
                  onRunScenario={({ prompt, offenseDate }) => {
                    setInput(prompt);
                    void handleSend(prompt, offenseDate ?? "");
                  }}
                />
              </div>
            ) : (
              /* Centered ChatGPT / Gemini Message Thread */
              <div className="space-y-6">
                {messages.map((msg) => {
                  const isCurrentStreaming =
                    isStreaming &&
                    msg.role === "assistant" &&
                    msg.id === lastAssistantId;
                  const verifiedCount = msg.citations.filter(
                    (c) => c.verified !== false
                  ).length;
                  const isGuardrailTriggered =
                    msg.guardrails?.status === "ESCALATED" ||
                    msg.guardrails?.status === "BLOCKED";
                  const helplines =
                    msg.guardrails?.helplines &&
                    msg.guardrails.helplines.length > 0
                      ? msg.guardrails.helplines
                      : DEFAULT_HELPLINES;

                  if (msg.role === "user") {
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18 }}
                        className="flex justify-end"
                      >
                        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#070B14] px-4 py-3 text-white shadow-sm">
                          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                            {msg.content}
                          </p>
                          <div className="mt-1 text-right font-mono text-[10px] text-slate-400">
                            {msg.timestamp}
                          </div>
                        </div>
                      </motion.div>
                    );
                  }

                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-start gap-3"
                    >
                      {/* Assistant Avatar */}
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#070B14] text-amber-400 shadow-xs">
                        <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-2.5">
                        {/* Optional Guardrails / Crisis Helpline Banner */}
                        {isGuardrailTriggered && (
                          <div
                            className={`rounded-xl border p-3.5 ${
                              msg.guardrails?.status === "BLOCKED"
                                ? "border-rose-300 bg-rose-50 text-rose-950"
                                : "border-amber-300 bg-amber-50 text-amber-950"
                            }`}
                          >
                            <div className="flex items-center gap-2 text-xs font-bold">
                              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
                              <span>
                                {msg.guardrails?.status === "BLOCKED"
                                  ? "Safety Guardrail Activated"
                                  : "Urgent Safety & Crisis Helplines"}
                              </span>
                            </div>
                            {msg.guardrails?.reason && (
                              <p className="mt-1 text-xs leading-relaxed opacity-90">
                                {msg.guardrails.reason}
                              </p>
                            )}
                            <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              {helplines.map((h) => (
                                <a
                                  key={h.number}
                                  href={`tel:${h.number}`}
                                  className="flex items-center justify-between rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-white"
                                >
                                  <span className="inline-flex items-center gap-1.5 truncate">
                                    <PhoneCall className="h-3 w-3 shrink-0 text-emerald-600" />
                                    <span className="truncate">{h.name}</span>
                                  </span>
                                  <span className="font-mono font-bold text-rose-700">
                                    {h.number}
                                  </span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Compact VerificationTrace (streaming -> emerald pill) */}
                        <VerificationTrace
                          isStreaming={isCurrentStreaming}
                          verifiedCount={verifiedCount}
                          offenseDate={incidentDate || undefined}
                          confidenceScore={msg.confidence?.score}
                          confidenceLabel={msg.confidence?.label}
                        />

                        {/* Clean Markdown Legal Answer */}
                        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
                          {!stripClarifyMarker(msg.content) ? (
                            <div className="flex items-center gap-2.5 py-1 text-xs font-medium text-slate-500">
                              <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
                              <span>
                                Grounding answer in Indian Bare Acts &amp;
                                Supreme Court precedents…
                              </span>
                            </div>
                          ) : (
                            <MarkdownAnswer
                              content={stripClarifyMarker(msg.content)}
                            />
                          )}

                          {/* Bottom Action Row on every completed answer */}
                          {!isCurrentStreaming && msg.content.trim() && (
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenSources(msg.id)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 transition hover:border-emerald-400 hover:bg-emerald-100"
                                >
                                  <BookOpen className="h-3.5 w-3.5 text-emerald-600" />
                                  <span>
                                    View Sources ({msg.citations.length})
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void handleCopyAnswer(msg)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <>
                                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3.5 w-3.5" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void handleSpeakAnswer(msg)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                    speakingMsgId === msg.id
                                      ? "border-amber-300 bg-amber-50 text-amber-900"
                                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                                  }`}
                                >
                                  {speakingMsgId === msg.id ? (
                                    <>
                                      <VolumeX className="h-3.5 w-3.5 text-amber-600" />
                                      <span>Stop</span>
                                    </>
                                  ) : (
                                    <>
                                      <Volume2 className="h-3.5 w-3.5" />
                                      <span>Speak</span>
                                    </>
                                  )}
                                </button>
                              </div>

                              {/* Compact Confidence Badge */}
                              {msg.confidence && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                                    msg.confidence.label === "High"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                      : msg.confidence.label === "Low"
                                        ? "border-rose-200 bg-rose-50 text-rose-800"
                                        : "border-amber-200 bg-amber-50 text-amber-800"
                                  }`}
                                >
                                  <ShieldCheck className="h-3 w-3" />
                                  <span>
                                    {msg.confidence.label} ·{" "}
                                    {msg.confidence.score}%
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Interactive Clarifying Questions Card (latest assistant message only) */}
                        {msg.id === lastAssistantId &&
                          msg.clarifying_questions &&
                          msg.clarifying_questions.length > 0 &&
                          !msg.clarificationDismissed &&
                          !isStreaming && (
                            <motion.div
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2 }}
                              className="rounded-2xl border border-amber-300/80 bg-[#FAF7F0] p-4 shadow-[0_4px_18px_rgba(180,130,40,0.08)]"
                            >
                              <div className="mb-3 flex items-center gap-2">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-amber-300/80 bg-amber-100/80 text-amber-700">
                                  <Sparkles
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </span>
                                <h3 className="text-xs font-bold tracking-tight text-slate-900">
                                  A few quick details for a complete legal plan
                                  (optional)
                                </h3>
                              </div>

                              <div className="space-y-3">
                                {msg.clarifying_questions.map((q) => {
                                  const answerKey = `${msg.id}:${q.id}`;
                                  const currentVal =
                                    clarifyAnswers[answerKey] ?? "";
                                  return (
                                    <div
                                      key={q.id}
                                      className="rounded-xl border border-amber-200/70 bg-white/90 p-3"
                                    >
                                      <label
                                        htmlFor={`clarify-${answerKey}`}
                                        className="block text-xs font-semibold text-slate-800"
                                      >
                                        {q.question}
                                      </label>

                                      {q.quick_options &&
                                        q.quick_options.length > 0 && (
                                          <div className="mt-2 flex flex-wrap gap-1.5">
                                            {q.quick_options.map((opt) => {
                                              const isSelected =
                                                currentVal === opt;
                                              return (
                                                <button
                                                  key={opt}
                                                  type="button"
                                                  onClick={() =>
                                                    setClarifyAnswers(
                                                      (prev) => ({
                                                        ...prev,
                                                        [answerKey]: opt,
                                                      })
                                                    )
                                                  }
                                                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                                    isSelected
                                                      ? "border-amber-500 bg-amber-500 text-slate-950 shadow-xs"
                                                      : "border-amber-200/90 bg-amber-50/70 text-amber-950 hover:border-amber-400 hover:bg-amber-100/80"
                                                  }`}
                                                >
                                                  {opt}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        )}

                                      <input
                                        id={`clarify-${answerKey}`}
                                        type="text"
                                        value={currentVal}
                                        onChange={(e) =>
                                          setClarifyAnswers((prev) => ({
                                            ...prev,
                                            [answerKey]: e.target.value,
                                          }))
                                        }
                                        placeholder={
                                          q.placeholder ||
                                          "Type your answer or leave blank..."
                                        }
                                        className="mt-2 w-full rounded-lg border border-slate-200 bg-[#FAF9F6] px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/15"
                                      />
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSubmitClarification(msg)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#070B14] px-3.5 py-2 text-xs font-bold text-amber-300 shadow-xs transition hover:bg-slate-800 hover:text-amber-200"
                                >
                                  <span>Submit Details →</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSkipClarification(msg.id)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50/70 hover:text-slate-950"
                                >
                                  <span>Skip &amp; Give Full Answer Now</span>
                                </button>
                              </div>
                            </motion.div>
                          )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Inline Error Banner */}
        {errorBanner && (
          <div className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950 sm:mx-8">
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="truncate">{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner("")}
              className="rounded p-0.5 text-amber-700 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Docked Bottom Auto-Growing Composer (NEVER overlaps messages) */}
        <div className="shrink-0 border-t border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="mx-auto max-w-3xl rounded-2xl border border-slate-200/90 bg-[#FAF9F6] p-2 shadow-xs transition focus-within:border-[#070B14] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#070B14]/10"
          >
            {/* Auto-growing Textarea (min 48px, max 200px, all typed text visible) */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                t.pages.ask.placeholder ||
                "Ask about BNS, BNSS, IPC, FIR rights, cheque bounce, consumer disputes… (Shift+Enter for new line)"
              }
              disabled={isStreaming}
              className="block max-h-[200px] min-h-[48px] w-full resize-none overflow-y-auto bg-transparent px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
            />

            {/* Clean Bottom Toolbar inside Composer */}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 px-2 pt-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Inline Offense Date Picker Pill */}
                <label
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    incidentDate
                      ? incidentDate < CUTOFF_DATE
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Offense Date:</span>
                  <input
                    type="date"
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    aria-label="Offense Date"
                    className="w-[108px] cursor-pointer bg-transparent font-mono text-[10.5px] font-semibold focus:outline-none"
                  />
                  {incidentDate && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setIncidentDate("");
                      }}
                      title="Clear offense date"
                      className="rounded-full p-0.5 hover:bg-black/10"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </label>

                {/* Search Grounding Toggle Pill */}
                <button
                  type="button"
                  onClick={() => setUseWebSearch((v) => !v)}
                  aria-pressed={useWebSearch}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    useWebSearch
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  <Globe className="h-3 w-3" aria-hidden="true" />
                  <span>Web {useWebSearch ? "ON" : "OFF"}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Quick Voice Button -> Opens Right Rail Voice Tab */}
                <button
                  type="button"
                  onClick={() => {
                    setRightTab("voice");
                    setRightOpen(true);
                    setMobileRightOpen(true);
                  }}
                  title="Open Live Voice Copilot"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-900"
                >
                  <Mic className="h-3.5 w-3.5 text-amber-600" />
                  <span className="hidden sm:inline">Voice</span>
                </button>

                {/* Send or Stop Button */}
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStopStreaming}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#070B14] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5 text-amber-400" />
                    <span>{t.actions.send}</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </section>

      {/* COLUMN 3: Desktop Collapsible & Resizable Right Context & Tools Panel */}
      {rightOpen && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize right panel"
            title="Drag to resize · Double-click to reset"
            onMouseDown={(e) => startResize("right", e)}
            onDoubleClick={() => setRightWidth(DEFAULT_RIGHT_WIDTH)}
            className="hidden w-1.5 shrink-0 cursor-col-resize select-none bg-transparent transition-colors hover:bg-amber-500/40 active:bg-amber-500/70 lg:block"
          />
          <aside
            style={{ width: rightWidth }}
            className="hidden shrink-0 border-l border-slate-200/90 lg:block"
          >
            {renderRightPanel()}
          </aside>
        </>
      )}

      {/* Mobile Right Drawer Overlay */}
      <AnimatePresence>
        {mobileRightOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileRightOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
            />
            <motion.aside
              initial={{ x: 320 }}
              animate={{ x: 0 }}
              exit={{ x: 320 }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="fixed inset-y-0 right-0 z-50 w-80 max-w-[90vw] shadow-2xl lg:hidden"
            >
              {renderRightPanel()}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
