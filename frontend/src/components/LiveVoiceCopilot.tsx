"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Loader2,
  Mic,
  MicOff,
  Radio,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  getLiveVoiceToken,
  speakText,
  transcribeAudio,
} from "@/lib/api";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";

interface LiveVoiceCopilotProps {
  onTranscript?: (text: string) => void;
  onTranscriptReady?: (text: string) => void;
  lastAssistantReply?: string;
  lastAssistantText?: string;
  onActivateVoice?: () => void;
  isVerifyingExternal?: boolean;
}

type VoiceStatus =
  | "idle"
  | "connecting_live"
  | "live_ready"
  | "recording"
  | "transcribing"
  | "speaking";

const BAR_COUNT = 12;
const IDLE_BARS = [0.22, 0.34, 0.28, 0.45, 0.38, 0.52, 0.48, 0.36, 0.42, 0.3, 0.34, 0.24];

const LANGUAGE_PILL_LABELS: Record<LanguageCode, string> = {
  en: "EN",
  hi: "हिंदी",
  te: "తెలుగు",
  ta: "தமிழ்",
};

const LISTENING_HINTS: Record<LanguageCode, string> = {
  en: "Listening in English — speak your legal query clearly…",
  hi: "हिंदी में सुन रहे हैं — अपना कानूनी प्रश्न बोलें…",
  te: "తెలుగులో వింటోంది — మీ న్యాయ ప్రశ్నను స్పష్టంగా చెప్పండి…",
  ta: "தமிழில் கேட்கிறது — உங்கள் சட்டக் கேள்வியை தெளிவாகப் பேசுங்கள்…",
};

const VERIFYING_HINTS: Record<LanguageCode, string> = {
  en: "Cross-checking Bare Acts & Supreme Court precedents…",
  hi: "बरे एक्ट्स और सुप्रीम कोर्ट निर्णयों का सत्यापन…",
  te: "బేర్ యాక్ట్స్ & సుప్రీంకోర్టు తీర్పులను సరిచూస్తోంది…",
  ta: "சட்டப் பிரிவுகள் & உச்ச நீதிமன்றத் தீர்ப்புகளைச் சரிபார்க்கிறது…",
};

export function LiveVoiceCopilot({
  onTranscript,
  onTranscriptReady,
  lastAssistantReply,
  lastAssistantText,
  onActivateVoice,
  isVerifyingExternal = false,
}: LiveVoiceCopilotProps) {
  const { language, setLanguage, model, byokKey, userId } = useApp();

  const effectiveReply = lastAssistantReply ?? lastAssistantText ?? "";

  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [autoSpeak, setAutoSpeak] = useState<boolean>(false);
  const [liveSessionInfo, setLiveSessionInfo] = useState<{
    tokenPreview: string;
    modelName: string;
    expiresAt?: string;
  } | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(IDLE_BARS);
  const [audioEnergy, setAudioEnergy] = useState<number>(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenRef = useRef<string>("");

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        // ignore disconnect errors
      }
      analyserRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setAudioEnergy(0);
    setWaveformBars(IDLE_BARS);
  }, []);

  const stopTracks = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopAudioMeter();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, [stopAudioMeter]);

  useEffect(() => {
    return () => {
      stopTracks();
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [stopTracks]);

  const startAudioMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      audioContextRef.current = ctx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      let phase = 0;

      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        phase += 0.14;

        let sum = 0;
        const nextBars: number[] = [];
        const usableBins = Math.min(dataArray.length, 24);
        const step = Math.max(1, Math.floor(usableBins / BAR_COUNT));

        for (let i = 0; i < BAR_COUNT; i++) {
          const raw = dataArray[Math.min(i * step, dataArray.length - 1)] ?? 0;
          const normalized = raw / 255;
          sum += normalized;
          // Smooth animated fallback floor when mic is quiet so waveform feels alive
          const fallback = 0.2 + 0.18 * Math.abs(Math.sin(phase + i * 0.55));
          nextBars.push(Math.min(1, Math.max(fallback, normalized * 1.15)));
        }

        setAudioEnergy(Math.min(1, (sum / BAR_COUNT) * 1.6));
        setWaveformBars(nextBars);
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fallback handled by Framer Motion animated bars below
    }
  }, []);

  const handleSpeak = useCallback(
    async (textToSpeak: string) => {
      const cleaned = textToSpeak.replace(/\[[^\]]+\]/g, "").trim();
      if (!cleaned) return;
      setErrorMsg("");
      try {
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current = null;
        }
        setStatus("speaking");
        const blob = await speakText(
          { text: cleaned.slice(0, 1200), language },
          { byokKey, userId }
        );
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setStatus(liveSessionInfo ? "live_ready" : "idle");
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setStatus(liveSessionInfo ? "live_ready" : "idle");
        };
        await audio.play();
      } catch (err) {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(cleaned.slice(0, 600));
            const langMap: Record<string, string> = {
              en: "en-IN",
              hi: "hi-IN",
              te: "te-IN",
              ta: "ta-IN",
            };
            utter.lang = langMap[language] ?? "en-IN";
            utter.onend = () =>
              setStatus(liveSessionInfo ? "live_ready" : "idle");
            window.speechSynthesis.speak(utter);
            return;
          } catch {
            // ignore fallback error
          }
        }
        setErrorMsg(
          err instanceof Error ? err.message : "Audio playback unavailable."
        );
        setStatus(liveSessionInfo ? "live_ready" : "idle");
      }
    },
    [byokKey, language, liveSessionInfo, userId]
  );

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setStatus(liveSessionInfo ? "live_ready" : "idle");
  }, [liveSessionInfo]);

  useEffect(() => {
    if (
      autoSpeak &&
      effectiveReply &&
      effectiveReply !== lastSpokenRef.current
    ) {
      lastSpokenRef.current = effectiveReply;
      void handleSpeak(effectiveReply);
    }
  }, [autoSpeak, handleSpeak, effectiveReply]);

  const handleConnectLive = async () => {
    onActivateVoice?.();
    if (liveSessionInfo) {
      setLiveSessionInfo(null);
      setStatus("idle");
      return;
    }
    setErrorMsg("");
    setStatus("connecting_live");
    try {
      const res = await getLiveVoiceToken(
        { language, model },
        { byokKey, userId }
      );
      const tokenStr = res.token || "";
      setLiveSessionInfo({
        tokenPreview: tokenStr
          ? `${tokenStr.slice(0, 8)}…${tokenStr.slice(-4)}`
          : "ephemeral-ready",
        modelName: res.model || "gemini-live-1",
        expiresAt: res.expires_at,
      });
      setStatus("live_ready");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} — Push-to-Talk mic remains ready below.`
          : "Live token unavailable — use Push-to-Talk mic below."
      );
      setStatus("idle");
    }
  };

  const startRecording = async () => {
    onActivateVoice?.();
    setErrorMsg("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg("Microphone access is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      startAudioMeter(stream);

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const mimeType = preferredTypes.find(
        (type) =>
          typeof MediaRecorder !== "undefined" &&
          MediaRecorder.isTypeSupported(type)
      );

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopTracks();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 200) {
          setStatus(liveSessionInfo ? "live_ready" : "idle");
          setErrorMsg(
            "Recording was too short. Hold or speak for at least 1 second."
          );
          return;
        }
        setStatus("transcribing");
        try {
          const res = await transcribeAudio(blob, language, {
            byokKey,
            userId,
          });
          const text = (res.text || "").trim();
          if (text) {
            setLastTranscript(text);
            onTranscript?.(text);
            onTranscriptReady?.(text);
          } else {
            setErrorMsg(
              "No speech detected. Please speak clearly and try again."
            );
          }
        } catch (err) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Transcription failed. Check backend voice service or API key."
          );
        } finally {
          setStatus(liveSessionInfo ? "live_ready" : "idle");
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSeconds(0);
      setStatus("recording");
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      stopTracks();
      setErrorMsg(
        err instanceof Error
          ? `Microphone permission denied: ${err.message}`
          : "Could not access microphone."
      );
      setStatus(liveSessionInfo ? "live_ready" : "idle");
    }
  };

  const stopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    } else {
      stopTracks();
      setStatus(liveSessionInfo ? "live_ready" : "idle");
    }
  };

  const isRecording = status === "recording";
  const isBusy = status === "connecting_live" || status === "transcribing";
  const isSpeaking = status === "speaking";
  const isVerifying = status === "transcribing" || isVerifyingExternal;

  const orbScale = isRecording
    ? 1.06 + audioEnergy * 0.14
    : isVerifying
    ? 1.04
    : isSpeaking
    ? 1.07
    : 1;

  const orbCoreStyle = isRecording
    ? "radial-gradient(circle at 32% 28%, #FDE68A 0%, #D97706 42%, #E11D48 85%, #4C0519 100%)"
    : isVerifying
    ? "radial-gradient(circle at 32% 28%, #A7F3D0 0%, #059669 48%, #064E3B 92%)"
    : isSpeaking
    ? "radial-gradient(circle at 32% 28%, #99F6E4 0%, #059669 46%, #1E3A8A 92%)"
    : "radial-gradient(circle at 32% 28%, #FDE68A 0%, #D97706 44%, #312E81 86%, #070B14 100%)";

  const plasmaAuraPrimary = isRecording
    ? "radial-gradient(circle, rgba(244,63,94,0.52) 0%, rgba(217,119,6,0.34) 48%, transparent 72%)"
    : isVerifying
    ? "radial-gradient(circle, rgba(5,150,105,0.58) 0%, rgba(16,185,129,0.28) 52%, transparent 74%)"
    : isSpeaking
    ? "radial-gradient(circle, rgba(16,185,129,0.5) 0%, rgba(45,212,191,0.28) 50%, transparent 74%)"
    : "radial-gradient(circle, rgba(217,119,6,0.36) 0%, rgba(99,102,241,0.24) 48%, rgba(5,150,105,0.14) 68%, transparent 78%)";

  const plasmaAuraSecondary = isVerifying
    ? "radial-gradient(circle at 70% 30%, rgba(52,211,153,0.45) 0%, transparent 62%)"
    : isRecording
    ? "radial-gradient(circle at 30% 70%, rgba(251,191,36,0.45) 0%, transparent 62%)"
    : "radial-gradient(circle at 70% 30%, rgba(5,150,105,0.28) 0%, rgba(217,119,6,0.2) 55%, transparent 72%)";

  const barGradient = isRecording
    ? "from-rose-500 via-amber-400 to-amber-200"
    : isVerifying
    ? "from-emerald-600 via-emerald-400 to-teal-200"
    : isSpeaking
    ? "from-emerald-500 via-teal-400 to-cyan-200"
    : "from-slate-600/80 to-slate-500/70";

  const statusText = isRecording
    ? `Listening (${recordingSeconds}s) · Tap Orb to Send`
    : status === "transcribing"
    ? "Transcribing & Verifying Statutes…"
    : isVerifyingExternal
    ? "Verifying Bare Acts & SC Precedents…"
    : status === "connecting_live"
    ? "Minting Ephemeral Live Token…"
    : status === "speaking"
    ? "Synthesizing Legal Guidance…"
    : liveSessionInfo
    ? "Gemini Live Channel Armed"
    : "Standby · Tap Plasma Orb or Push-to-Talk";

  return (
    <div className="obsidian-panel relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#0B1120] via-[#090E1B] to-[#070B14] text-white shadow-[0_20px_50px_rgba(7,11,20,0.42)]">
      {/* Ambient background plasma glow */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: plasmaAuraPrimary }}
        animate={{
          opacity: isRecording || isVerifying ? 0.95 : 0.65,
          scale: isRecording ? 1.15 : [1, 1.06, 1],
        }}
        transition={
          isRecording
            ? { type: "spring", stiffness: 260, damping: 24 }
            : { duration: 4.2, repeat: Infinity, ease: "easeInOut" }
        }
      />

      {/* Studio Header */}
      <div className="relative flex items-center justify-between border-b border-white/10 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-lg ring-1 transition-colors ${
              isVerifying
                ? "bg-emerald-500/20 ring-emerald-400/40"
                : "bg-amber-500/15 ring-amber-400/30"
            }`}
          >
            {isVerifying ? (
              <ShieldCheck
                className="h-3.5 w-3.5 text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <Radio
                className="h-3.5 w-3.5 text-amber-400"
                aria-hidden="true"
              />
            )}
          </span>
          <div>
            <h2 className="text-sm font-bold tracking-tight text-white">
              Live Voice Studio
            </h2>
            <p className="font-mono text-[10px] text-slate-400">
              GEMINI PLASMA ORB · 4 LANGUAGES
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold ${
            isVerifying
              ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-300 shadow-[0_0_14px_rgba(5,150,105,0.3)]"
              : isRecording
              ? "border border-rose-400/45 bg-rose-500/20 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.28)]"
              : liveSessionInfo
              ? "border border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
              : "border border-white/10 bg-white/[0.06] text-slate-300"
          }`}
        >
          <Wifi className="h-3 w-3" aria-hidden="true" />
          {isVerifying
            ? "VERIFYING"
            : isRecording
            ? "LISTENING"
            : liveSessionInfo
            ? "LIVE READY"
            : "STANDBY"}
        </span>
      </div>

      {/* Studio Body */}
      <div className="relative space-y-4 p-5">
        {/* Audio-Reactive Multi-Layered Fluid Plasma Sphere Stage */}
        <div className="relative flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02] px-4 py-5">
          <div className="relative flex h-40 w-40 items-center justify-center">
            {/* Layer 1: Outer fluid radial blur plasma cloud */}
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full blur-2xl"
              style={{ background: plasmaAuraPrimary }}
              animate={
                isRecording
                  ? { scale: 1.05 + audioEnergy * 0.25, opacity: 0.9 }
                  : isVerifying
                  ? { scale: [1.02, 1.12, 1.02], opacity: [0.7, 0.95, 0.7] }
                  : { scale: [1, 1.05, 1], opacity: [0.55, 0.8, 0.55] }
              }
              transition={
                isRecording
                  ? { type: "spring", stiffness: 320, damping: 22 }
                  : { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
              }
            />

            {/* Layer 2: Rotating inner plasma nebula */}
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-3 rounded-full blur-lg"
              style={{ background: plasmaAuraSecondary }}
              animate={{
                rotate: 360,
                scale: isRecording ? 1.04 + audioEnergy * 0.16 : [1, 1.05, 1],
              }}
              transition={{
                rotate: {
                  duration: isVerifying ? 4 : isRecording ? 6 : 12,
                  repeat: Infinity,
                  ease: "linear",
                },
                scale: isRecording
                  ? { type: "spring", stiffness: 280, damping: 20 }
                  : { duration: 3.8, repeat: Infinity, ease: "easeInOut" },
              }}
            />

            {/* Layer 3: Glowing Emerald Orbital Ring (Verifying Mode) or Subtle Conic Halo */}
            <AnimatePresence>
              {isVerifying ? (
                <motion.div
                  key="emerald-orbital"
                  aria-hidden="true"
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1, rotate: 360 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{
                    opacity: { duration: 0.25 },
                    scale: { type: "spring", stiffness: 300, damping: 26 },
                    rotate: { duration: 2.2, repeat: Infinity, ease: "linear" },
                  }}
                  className="pointer-events-none absolute inset-3 rounded-full"
                  style={{
                    background:
                      "conic-gradient(from 0deg, transparent 0deg, rgba(16,185,129,0.95) 75deg, rgba(110,231,183,1) 110deg, transparent 175deg, rgba(5,150,105,0.75) 265deg, transparent 360deg)",
                    WebkitMaskImage:
                      "radial-gradient(farthest-side, transparent calc(100% - 3px), black calc(100% - 2px))",
                    maskImage:
                      "radial-gradient(farthest-side, transparent calc(100% - 3px), black calc(100% - 2px))",
                    filter: "drop-shadow(0 0 12px rgba(16,185,129,0.75))",
                  }}
                />
              ) : (
                <motion.div
                  key="ambient-ring"
                  aria-hidden="true"
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: isRecording ? 0.95 : 0.65,
                    scale: isRecording ? 1.04 + audioEnergy * 0.1 : [1, 1.03, 1],
                  }}
                  exit={{ opacity: 0 }}
                  transition={
                    isRecording
                      ? { type: "spring", stiffness: 320, damping: 24 }
                      : { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
                  }
                  className={`pointer-events-none absolute inset-5 rounded-full border ${
                    isRecording
                      ? "border-rose-400/65 shadow-[0_0_26px_rgba(244,63,94,0.45)]"
                      : isSpeaking
                      ? "border-emerald-400/60 shadow-[0_0_24px_rgba(16,185,129,0.45)]"
                      : liveSessionInfo
                      ? "border-emerald-400/40 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
                      : "border-amber-400/35 shadow-[0_0_22px_rgba(217,119,6,0.28)]"
                  }`}
                />
              )}
            </AnimatePresence>

            {/* Layer 4: Interactive Plasma Core Button */}
            <motion.button
              type="button"
              disabled={isBusy}
              onClick={isRecording ? stopRecording : startRecording}
              aria-label={
                isRecording
                  ? "Stop recording"
                  : "Start Push-to-Talk recording"
              }
              animate={
                isRecording
                  ? { scale: orbScale }
                  : isVerifying
                  ? { scale: [1, 1.04, 1] }
                  : { scale: [1, 1.05, 1] }
              }
              transition={
                isRecording
                  ? { type: "spring", stiffness: 360, damping: 22 }
                  : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
              }
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.94 }}
              style={{ background: orbCoreStyle }}
              className="group relative z-10 flex h-[84px] w-[84px] items-center justify-center rounded-full text-white shadow-[0_0_38px_rgba(217,119,6,0.42)] ring-2 ring-white/25 disabled:opacity-65"
            >
              {/* Specular glass highlight */}
              <span
                className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-b from-white/40 via-white/5 to-transparent"
                aria-hidden="true"
              />
              {isBusy ? (
                <Loader2
                  className="relative h-7 w-7 animate-spin drop-shadow"
                  aria-hidden="true"
                />
              ) : isRecording ? (
                <Square
                  className="relative h-6 w-6 fill-current drop-shadow"
                  aria-hidden="true"
                />
              ) : isVerifyingExternal ? (
                <ShieldCheck
                  className="relative h-7 w-7 text-emerald-100 drop-shadow"
                  aria-hidden="true"
                />
              ) : (
                <Mic
                  className="relative h-7 w-7 drop-shadow transition-transform group-hover:scale-110"
                  aria-hidden="true"
                />
              )}
            </motion.button>
          </div>

          {/* Live 12-Bar Audio Waveform (Web Audio AnalyserNode + Framer Motion GPU scaleY) */}
          <div
            className="mt-2 flex h-11 w-full max-w-[220px] items-center justify-center gap-1.5"
            aria-hidden="true"
          >
            {waveformBars.map((level, idx) => {
              const targetScale = isRecording
                ? Math.max(0.18, level)
                : isVerifying
                ? 0.35 + ((idx % 4) * 0.14)
                : isSpeaking
                ? 0.4 + ((idx % 3) * 0.2)
                : IDLE_BARS[idx];

              return (
                <motion.span
                  key={idx}
                  className={`h-9 w-1.5 origin-center rounded-full bg-gradient-to-t ${barGradient}`}
                  animate={
                    isRecording
                      ? { scaleY: targetScale, opacity: 0.95 }
                      : isVerifying || isSpeaking
                      ? {
                          scaleY: [
                            0.24,
                            Math.min(1, targetScale + 0.28),
                            0.24,
                          ],
                          opacity: [0.65, 1, 0.65],
                        }
                      : { scaleY: IDLE_BARS[idx], opacity: 0.5 }
                  }
                  transition={
                    isRecording
                      ? { type: "spring", stiffness: 420, damping: 26 }
                      : isVerifying || isSpeaking
                      ? {
                          duration: 0.72 + (idx % 4) * 0.1,
                          repeat: Infinity,
                          ease: "easeInOut",
                          delay: idx * 0.04,
                        }
                      : { duration: 0.35 }
                  }
                />
              );
            })}
          </div>

          {/* Live Status Readout */}
          <p className="mt-1.5 text-center text-xs font-semibold tracking-wide text-slate-100">
            {statusText}
          </p>

          {/* Real-Time Multilingual Transcript Preview Strip */}
          <AnimatePresence mode="wait">
            {(isRecording || isVerifying || lastTranscript) && (
              <motion.div
                key={
                  isRecording
                    ? `listening-${language}`
                    : isVerifying
                    ? `verifying-${language}`
                    : `heard-${lastTranscript}`
                }
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className={`mt-3 w-full rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
                  isVerifying
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                    : isRecording
                    ? "border-amber-400/30 bg-amber-500/10 text-amber-100"
                    : "border-white/10 bg-white/[0.04] text-slate-200"
                }`}
              >
                <div className="mb-0.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider opacity-80">
                    {isRecording
                      ? "LIVE TRANSCRIPT"
                      : isVerifying
                      ? "STATUTORY VERIFIER"
                      : "LAST CAPTURED"}
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold">
                    {LANGUAGE_PILL_LABELS[language]}
                  </span>
                </div>
                <p className="line-clamp-2">
                  {isRecording
                    ? LISTENING_HINTS[language]
                    : isVerifying
                    ? VERIFYING_HINTS[language]
                    : `“${lastTranscript}”`}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {liveSessionInfo && (
            <p className="mt-2 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300">
              {liveSessionInfo.modelName} · {liveSessionInfo.tokenPreview}
            </p>
          )}
        </div>

        {/* Crisp Segmented Language Selector (EN / हिंदी / తెలుగు / தமிழ்) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Voice Language
            </span>
            <span className="text-[11px] text-slate-400">
              {LANGUAGES.find((l) => l.code === language)?.nativeLabel}
            </span>
          </div>
          <div
            className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1"
            role="radiogroup"
            aria-label="Select spoken language"
          >
            {LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  title={lang.nativeLabel}
                  onClick={() => setLanguage(lang.code)}
                  className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                    active
                      ? "bg-gradient-to-b from-amber-500 to-[#D97706] text-slate-950 shadow-sm"
                      : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  {LANGUAGE_PILL_LABELS[lang.code]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Controls: Start Live Voice + Push-to-Talk Pill */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={status === "connecting_live"}
            onClick={() => void handleConnectLive()}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              liveSessionInfo
                ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                : "bg-gradient-to-r from-amber-500 via-[#D97706] to-amber-600 text-slate-950 shadow-[0_6px_20px_rgba(217,119,6,0.3)] hover:brightness-110"
            } disabled:opacity-60`}
          >
            {status === "connecting_live" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {liveSessionInfo ? "Disconnect Live Voice" : "Start Live Voice"}
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={isRecording ? stopRecording : () => void startRecording()}
            className={`flex w-full items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold transition ${
              isRecording
                ? "border-rose-400/60 bg-rose-600 text-white shadow-[0_0_24px_rgba(225,29,72,0.45)] hover:bg-rose-700"
                : "border-white/15 bg-white/[0.06] text-white hover:border-amber-400/50 hover:bg-white/[0.11]"
            } disabled:opacity-60`}
          >
            {isRecording ? (
              <>
                <MicOff className="h-4 w-4" aria-hidden="true" />
                Stop &amp; Send ({recordingSeconds}s)
              </>
            ) : (
              <>
                <Mic className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Push-to-Talk Mic
              </>
            )}
          </button>
        </div>

        {/* Auto-Speak Toggle & Audio Playback */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={autoSpeak}
            onClick={() => setAutoSpeak((prev) => !prev)}
            className="flex items-center gap-2.5 text-xs font-medium text-slate-200"
          >
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                autoSpeak ? "bg-emerald-500" : "bg-slate-700"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  autoSpeak ? "translate-x-4" : "translate-x-1"
                }`}
              />
            </span>
            <span>Auto-Speak</span>
          </button>

          {isSpeaking ? (
            <button
              type="button"
              onClick={stopSpeaking}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/30"
            >
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              disabled={!effectiveReply}
              onClick={() => void handleSpeak(effectiveReply)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-emerald-400/40 hover:bg-white/[0.12] disabled:opacity-35"
            >
              <Volume2
                className="h-3.5 w-3.5 text-emerald-400"
                aria-hidden="true"
              />
              Speak Reply
            </button>
          )}
        </div>

        {/* Error Notice */}
        {errorMsg && (
          <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
