"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Calendar,
  FileCheck2,
  Gavel,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import type { LanguageCode } from "@/lib/i18n";

export interface ScenarioPreset {
  id: string;
  title: string;
  subtitle: string;
  statuteTag: string;
  offenseDate?: string;
  prompt: string;
  accent: "gold" | "emerald" | "indigo";
}

export interface SpotlightScenarioGridProps {
  language: LanguageCode;
  onRunScenario: (scenario: { prompt: string; offenseDate?: string }) => void;
}

interface LocalizedScenarioConfig {
  id: string;
  statuteTag: string;
  offenseDate: string;
  accent: "gold" | "emerald" | "indigo";
  icon: "scale" | "shield-check" | "gavel" | "shield-alert" | "file-check" | "smartphone";
  title: Record<LanguageCode, string>;
  subtitle: Record<LanguageCode, string>;
  prompt: Record<LanguageCode, string>;
}

const SCENARIO_CONFIGS: LocalizedScenarioConfig[] = [
  {
    id: "bns-318-vs-ipc-420",
    statuteTag: "BNS § 318(4)",
    offenseDate: "2025-02-10",
    accent: "gold",
    icon: "scale",
    title: {
      en: "BNS 318 vs IPC 420 Fraud",
      hi: "BNS 318 बनाम IPC 420 धोखाधड़ी",
      te: "BNS 318 vs IPC 420 మోసం",
      ta: "BNS 318 vs IPC 420 மோசடி",
    },
    subtitle: {
      en: "Cheating & dishonest property delivery under post-2024 BNS vs legacy IPC.",
      hi: "जुलाई 2024 के बाद BNS बनाम पुराने IPC के तहत धोखाधड़ी और सजा की तुलना।",
      te: "జూలై 2024 తర్వాత BNS మరియు పాత IPC కింద మోసం, శిక్షల పోలిక.",
      ta: "ஜூலை 2024க்கு பிந்தைய BNS மற்றும் பழைய IPC மோசடி பிரிவுகளின் ஒப்பீடு.",
    },
    prompt: {
      en: "A contractor took ₹18 lakh advance on 10 Feb 2025 with fake invoices and vanished. Compare BNS Section 318(4) with legacy IPC Section 420, essential ingredients, punishment, and FIR strategy.",
      hi: "एक ठेकेदार ने 10 फरवरी 2025 को नकली बिलों के जरिए ₹18 लाख एडवांस लेकर फरार हो गया। BNS धारा 318(4) और पुरानी IPC धारा 420 के बीच अंतर, आवश्यक तत्व, सजा और FIR प्रक्रिया समझाएँ।",
      te: "ఒక కాంట్రాక్టర్ 10 ఫిబ్రవరి 2025న నకిలీ బిల్లులతో ₹18 లక్షల అడ్వాన్స్ తీసుకొని పరారయ్యాడు. BNS సెక్షన్ 318(4) మరియు పాత IPC సెక్షన్ 420 మధ్య తేడాలు, శిక్ష మరియు FIR ప్రక్రియను వివరించండి.",
      ta: "ஒரு ஒப்பந்ததாரர் 10 பிப்ரவரி 2025 அன்று போலி ரசீதுகள் மூலம் ₹18 லட்சம் முன்பணம் பெற்று தலைமறைவானார். BNS பிரிவு 318(4) மற்றும் பழைய IPC பிரிவு 420 ஆகியவற்றின் வேறுபாடுகள், தண்டனை மற்றும் FIR நடைமுறையை விளக்கவும்.",
    },
  },
  {
    id: "bnss-173-zero-fir",
    statuteTag: "BNSS § 173",
    offenseDate: "2025-01-20",
    accent: "emerald",
    icon: "shield-check",
    title: {
      en: "BNSS § 173 Zero FIR",
      hi: "BNSS § 173 ज़ीरो FIR और ई-FIR",
      te: "BNSS § 173 జీరో FIR & ఇ-FIR",
      ta: "BNSS § 173 ஜீரோ FIR & இ-FIR",
    },
    subtitle: {
      en: "Jurisdiction-free FIR, electronic filing, 3-day signing rule & SP escalation.",
      hi: "बिना क्षेत्राधिकार सीमा के ज़ीरो FIR, ई-FIR के 3 दिन में हस्ताक्षर और SP शिकायत।",
      te: "పరిధితో సంబంధం లేకుండా జీరో FIR, ఇ-FIR 3 రోజుల సంతకం నియమం & SP ఫిర్యాదు.",
      ta: "எல்லை வரம்பின்றி ஜீரோ FIR, இ-FIR 3 நாள் கையொப்ப விதி மற்றும் SP மேல்முறையீடு.",
    },
    prompt: {
      en: "Police refused to register an FIR citing wrong jurisdiction for an assault on 20 Jan 2025. Explain my rights under BNSS Section 173 (Zero FIR & e-FIR), the 3-day signature window, and remedies under BNSS § 173(4).",
      hi: "20 जनवरी 2025 की मारपीट घटना में पुलिस ने क्षेत्राधिकार का बहाना बनाकर FIR दर्ज करने से मना कर दिया। BNSS धारा 173 (ज़ीरो FIR व ई-FIR), 3 दिन में हस्ताक्षर नियम और BNSS § 173(4) के उपाय बताएँ।",
      te: "20 జనవరి 2025న జరిగిన దాడిపై పోలీస్ స్టేషన్ పరిధి కారణంతో FIR నమోదు చేయడానికి నిరాకరించింది. BNSS సెక్షన్ 173 (జీరో FIR & ఇ-FIR), 3 రోజుల సంతకం నియమం మరియు BNSS § 173(4) పరిష్కారాలను వివరించండి.",
      ta: "20 ஜனவரி 2025 அன்று நடந்த தாக்குதலுக்கு எல்லை காரணம் காட்டி போலீசார் FIR பதிவு செய்ய மறுத்தனர். BNSS பிரிவு 173 (ஜீரோ FIR & இ-FIR), 3 நாள் கையொப்ப விதி மற்றும் BNSS § 173(4) தீர்வுகளை விளக்கவும்.",
    },
  },
  {
    id: "ni-act-138-cheque-bounce",
    statuteTag: "NI Act § 138",
    offenseDate: "2025-02-05",
    accent: "indigo",
    icon: "gavel",
    title: {
      en: "NI Act § 138 Cheque Bounce",
      hi: "NI अधिनियम § 138 चेक बाउंस",
      te: "NI చట్టం § 138 చెక్ బౌన్స్",
      ta: "NI சட்டம் § 138 காசோலை மோசடி",
    },
    subtitle: {
      en: "30-day statutory demand notice, 15-day cure window & Magistrate complaint.",
      hi: "30 दिन का कानूनी नोटिस, 15 दिन की भुगतान अवधि और मजिस्ट्रेट शिकायत समयसीमा।",
      te: "30 రోజుల చట్టపరమైన నోటీసు, 15 రోజుల గడువు మరియు మెజిస్ట్రేట్ ఫిర్యాదు గడువు.",
      ta: "30 நாள் சட்ட நோட்டீஸ், 15 நாள் கால அவகாசம் மற்றும் மாஜிஸ்திரேட் புகார்.",
    },
    prompt: {
      en: "A business cheque of ₹6.5 lakh bounced for insufficient funds on 5 Feb 2025. Lay out the exact statutory timelines under NI Act Section 138 & 142, notice essentials, interim compensation under § 143A, and jurisdiction.",
      hi: "5 फरवरी 2025 को ₹6.5 लाख का व्यापारिक चेक अपर्याप्त राशि के कारण बाउंस हो गया। NI अधिनियम धारा 138 और 142 की समयसीमा, नोटिस की शर्तें और धारा 143A अंतरिम मुआवजा समझाएँ।",
      te: "5 ఫిబ్రవరి 2025న ₹6.5 లక్షల వ్యాపార చెక్ నిధులు లేకపోవడంతో బౌన్స్ అయింది. NI చట్టం సెక్షన్ 138 & 142 గడువులు, నోటీసు అంశాలు మరియు సెక్షన్ 143A తాత్కాలిక పరిహారం వివరించండి.",
      ta: "5 பிப்ரவரி 2025 அன்று ₹6.5 லட்சம் வணிக காசோலை போதிய நிதி இல்லாமல் திரும்பியது. NI சட்டம் பிரிவு 138 & 142 காலக்கெடு, நோட்டீஸ் விதிகள் மற்றும் பிரிவு 143A இடைக்கால இழப்பீட்டை விளக்கவும்.",
    },
  },
  {
    id: "legacy-ipc-420-pre-cutoff",
    statuteTag: "IPC § 420",
    offenseDate: "2024-03-14",
    accent: "gold",
    icon: "shield-alert",
    title: {
      en: "Legacy IPC 420 Pre-Cutoff",
      hi: "पूर्व-कटऑफ IPC 420 (जुलाई 2024 से पहले)",
      te: "కట్-ఆఫ్ ముందు IPC 420 కేసు",
      ta: "ஜூலை 2024க்கு முந்தைய IPC 420",
    },
    subtitle: {
      en: "Offense committed before July 1, 2024: BNS § 358 savings & BNSS § 531.",
      hi: "1 जुलाई 2024 से पहले हुए अपराध पर IPC लागू होना और BNSS § 531 का प्रभाव।",
      te: "జూలై 1, 2024 ముందు జరిగిన నేరానికి IPC వర్తింపు & BNSS § 531 నిబంధన.",
      ta: "ஜூலை 1, 2024க்கு முன் நடந்த குற்றத்திற்கு IPC பொருந்துமா மற்றும் BNSS § 531 விதி.",
    },
    prompt: {
      en: "An alleged cheating offense occurred on 14 March 2024, but the FIR is being filed now. Under Article 20(1), BNS § 358, and BNSS § 531, does legacy IPC § 420 apply for substantive liability while BNSS governs procedure?",
      hi: "कथित धोखाधड़ी 14 मार्च 2024 को हुई थी, लेकिन FIR अब दर्ज हो रही है। अनुच्छेद 20(1), BNS § 358 और BNSS § 531 के तहत क्या मूल अपराध पर IPC § 420 और प्रक्रिया पर BNSS लागू होगा?",
      te: "14 మార్చి 2024న జరిగిన మోసానికి ఇప్పుడు FIR నమోదవుతోంది. ఆర్టికల్ 20(1), BNS § 358 మరియు BNSS § 531 ప్రకారం IPC § 420 వర్తిస్తుందా మరియు ప్రక్రియకు BNSS వర్తిస్తుందా?",
      ta: "14 மார்ச் 2024 அன்று நடந்த மோசடிக்கு இப்போது FIR பதிவு செய்யப்படுகிறது. அரசியலமைப்பு பிரிவு 20(1), BNS § 358 மற்றும் BNSS § 531 கீழ் IPC § 420 பொருந்துமா என்பதை விளக்கவும்.",
    },
  },
  {
    id: "bnss-482-anticipatory-bail",
    statuteTag: "BNSS § 482",
    offenseDate: "2025-03-01",
    accent: "emerald",
    icon: "file-check",
    title: {
      en: "BNSS § 482 Anticipatory Bail",
      hi: "BNSS § 482 अग्रिम ज़मानत",
      te: "BNSS § 482 ముందస్తు బెయిల్",
      ta: "BNSS § 482 முன்ஜாமீன்",
    },
    subtitle: {
      en: "Pre-arrest bail factors, Arnesh Kumar / Satender Kumar Antil & BNSS § 35 notice.",
      hi: "गिरफ्तारी-पूर्व ज़मानत के मानदंड, अर्नेश कुमार दिशानिर्देश और BNSS § 35 नोटिस।",
      te: "అరెస్టుకు ముందు బెయిల్ అంశాలు, అర్నేష్ కుమార్ మార్గదర్శకాలు & BNSS § 35 నోటీసు.",
      ta: "கைதுக்கு முன் ஜாமீன் காரணிகள், அர்னேஷ் குமார் வழிகாட்டுதல் & BNSS § 35 நோட்டீஸ்.",
    },
    prompt: {
      en: "I apprehend arrest in a commercial dispute FIR registered on 1 March 2025. Explain anticipatory bail under BNSS Section 482 (formerly CrPC § 438), mandatory BNSS § 35(3) notice for ≤7-year offenses, and key SC precedents.",
      hi: "1 मार्च 2025 को दर्ज व्यापारिक विवाद FIR में मुझे गिरफ्तारी की आशंका है। BNSS धारा 482 (पूर्व CrPC § 438) के तहत अग्रिम ज़मानत, ≤7 वर्ष अपराध में BNSS § 35(3) नोटिस और सुप्रीम कोर्ट के प्रमुख फैसले बताएँ।",
      te: "1 మార్చి 2025న నమోదైన వ్యాపార వివాద FIR లో అరెస్ట్ భయం ఉంది. BNSS సెక్షన్ 482 (గత CrPC § 438) ముందస్తు బెయిల్, ≤7 ఏళ్ల నేరాలకు BNSS § 35(3) నోటీసు మరియు సుప్రీంకోర్టు తీర్పులను వివరించండి.",
      ta: "1 மார்ச் 2025 அன்று பதிவு செய்யப்பட்ட வணிக தகராறு FIR-ல் கைது அபாயம் உள்ளது. BNSS பிரிவு 482 (முன்னாள் CrPC § 438) முன்ஜாமீன், BNSS § 35(3) நோட்டீஸ் மற்றும் உச்ச நீதிமன்ற தீர்ப்புகளை விளக்கவும்.",
    },
  },
  {
    id: "bsa-63-electronic-evidence",
    statuteTag: "BSA § 63",
    offenseDate: "2025-02-18",
    accent: "indigo",
    icon: "smartphone",
    title: {
      en: "BSA § 63 Electronic Evidence",
      hi: "BSA § 63 इलेक्ट्रॉनिक साक्ष्य",
      te: "BSA § 63 ఎలక్ట్రానిక్ సాక్ష్యం",
      ta: "BSA § 63 மின்னணு ஆதாரம்",
    },
    subtitle: {
      en: "WhatsApp chats, UPI logs, Schedule certificate & hash value admissibility.",
      hi: "व्हाट्सएप चैट, UPI लॉग, अनुसूची प्रमाणपत्र और हैश वैल्यू की ग्राह्यता।",
      te: "వాట్సాప్ చాట్స్, UPI లాగ్స్, షెడ్యూల్ సర్టిఫికేట్ మరియు హ్యాష్ విలువ ఆమోదయోగ్యత.",
      ta: "வாட்ஸ்அப் உரையாடல், UPI பதிவுகள், அட்டவணை சான்றிதழ் & ஹாஷ் மதிப்பு ஏற்பு.",
    },
    prompt: {
      en: "How do I make WhatsApp chats, voice notes, and UPI screenshots from 18 Feb 2025 admissible in court under BSA Section 63 (replacing IEA § 65B)? Detail the Schedule Part A & Part B certificate and Arjun Panditrao principles.",
      hi: "18 फरवरी 2025 की व्हाट्सएप चैट, वॉइस नोट्स और UPI स्क्रीनशॉट को BSA धारा 63 (पूर्व IEA § 65B) के तहत अदालत में मान्य कैसे बनाएँ? अनुसूची भाग A व B प्रमाणपत्र और अर्जुन पंडितराव निर्णय समझाएँ।",
      te: "18 ఫిబ్రవరి 2025 నాటి వాట్సాప్ చాట్స్, వాయిస్ నోట్స్ మరియు UPI స్క్రీన్‌షాట్‌లను BSA సెక్షన్ 63 (గత IEA § 65B) కింద కోర్టులో ఎలా ఆమోదయోగ్యం చేయాలి? షెడ్యూల్ పార్ట్ A & B సర్టిఫికేట్ వివరించండి.",
      ta: "18 பிப்ரவரி 2025 அன்றைய வாட்ஸ்அப் சாட்கள், குரல் பதிவுகள் மற்றும் UPI திரைப்பிடிப்புகளை BSA பிரிவு 63 (முன்னாள் IEA § 65B) கீழ் நீதிமன்றத்தில் எவ்வாறு செல்லுபடியாக்குவது? அட்டவணை பகுதி A & B சான்றிதழை விளக்கவும்.",
    },
  },
];

const RUN_LABEL: Record<LanguageCode, string> = {
  en: "Run Scenario",
  hi: "परिदृश्य चलाएँ",
  te: "సన్నివేశం అమలు చేయండి",
  ta: "சூழலை இயக்கு",
};

const ACCENT_STYLES: Record<
  ScenarioPreset["accent"],
  {
    spotlightBorder: string;
    spotlightFill: string;
    tag: string;
    iconBox: string;
    cta: string;
  }
> = {
  gold: {
    spotlightBorder: "rgba(245, 158, 11, 0.55)",
    spotlightFill: "rgba(217, 119, 6, 0.14)",
    tag: "border-amber-400/35 bg-amber-500/15 text-amber-300",
    iconBox: "border-amber-400/30 bg-amber-500/15 text-amber-300",
    cta: "text-amber-300 group-hover:text-amber-200",
  },
  emerald: {
    spotlightBorder: "rgba(16, 185, 129, 0.55)",
    spotlightFill: "rgba(5, 150, 105, 0.14)",
    tag: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
    iconBox: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
    cta: "text-emerald-300 group-hover:text-emerald-200",
  },
  indigo: {
    spotlightBorder: "rgba(129, 140, 248, 0.55)",
    spotlightFill: "rgba(99, 102, 241, 0.14)",
    tag: "border-indigo-400/35 bg-indigo-500/15 text-indigo-200",
    iconBox: "border-indigo-400/30 bg-indigo-500/15 text-indigo-300",
    cta: "text-indigo-300 group-hover:text-indigo-200",
  },
};

function renderScenarioIcon(icon: LocalizedScenarioConfig["icon"]) {
  switch (icon) {
    case "scale":
      return <Scale className="h-4 w-4" />;
    case "shield-check":
      return <ShieldCheck className="h-4 w-4" />;
    case "gavel":
      return <Gavel className="h-4 w-4" />;
    case "shield-alert":
      return <ShieldAlert className="h-4 w-4" />;
    case "file-check":
      return <FileCheck2 className="h-4 w-4" />;
    case "smartphone":
      return <Smartphone className="h-4 w-4" />;
  }
}

export function SpotlightScenarioGrid({
  language,
  onRunScenario,
}: SpotlightScenarioGridProps) {
  const presets: (ScenarioPreset & { icon: LocalizedScenarioConfig["icon"] })[] =
    SCENARIO_CONFIGS.map((cfg) => ({
      id: cfg.id,
      title: cfg.title[language] ?? cfg.title.en,
      subtitle: cfg.subtitle[language] ?? cfg.subtitle.en,
      statuteTag: cfg.statuteTag,
      offenseDate: cfg.offenseDate,
      prompt: cfg.prompt[language] ?? cfg.prompt.en,
      accent: cfg.accent,
      icon: cfg.icon,
    }));

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty("--mx", `${x}px`);
    e.currentTarget.style.setProperty("--my", `${y}px`);
  };

  return (
    <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
      {presets.map((scenario, idx) => {
        const theme = ACCENT_STYLES[scenario.accent];
        const isLegacy =
          scenario.offenseDate !== undefined &&
          scenario.offenseDate < "2024-07-01";

        return (
          <motion.div
            key={scenario.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.28,
              delay: idx * 0.04,
              ease: "easeOut",
            }}
            whileHover={{ y: -2 }}
            onMouseMove={handleMouseMove}
            onClick={() =>
              onRunScenario({
                prompt: scenario.prompt,
                offenseDate: scenario.offenseDate,
              })
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onRunScenario({
                  prompt: scenario.prompt,
                  offenseDate: scenario.offenseDate,
                });
              }
            }}
            className="group relative cursor-pointer overflow-hidden rounded-2xl p-[1px] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
            style={{
              backgroundColor: "rgba(255, 255, 255, 0.09)",
            }}
          >
            {/* 60fps Cursor-Tracking Spotlight Border Layer (zero React re-renders) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              style={{
                background: `radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), ${theme.spotlightBorder}, transparent 70%)`,
              }}
            />

            {/* Card Inner Surface */}
            <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[15px] bg-[#070B14] p-4 text-[#FAF9F6]">
              {/* 60fps Cursor-Tracking Inner Glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                style={{
                  background: `radial-gradient(260px circle at var(--mx, 50%) var(--my, 50%), ${theme.spotlightFill}, transparent 72%)`,
                }}
              />

              <div className="relative z-10">
                {/* Top Row: Icon + Statute Tag */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${theme.iconBox}`}
                  >
                    {renderScenarioIcon(scenario.icon)}
                  </span>

                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-tight ${theme.tag}`}
                  >
                    {scenario.statuteTag}
                  </span>
                </div>

                {/* Title & Subtitle */}
                <h3 className="mt-3 font-display text-sm font-semibold leading-snug tracking-tight text-[#FAF9F6]">
                  {scenario.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 font-sans text-xs leading-relaxed text-slate-400">
                  {scenario.subtitle}
                </p>
              </div>

              {/* Footer: Offense Date Chip + Run Scenario CTA */}
              <div className="relative z-10 mt-4 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                {scenario.offenseDate ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                      isLegacy
                        ? "border-amber-400/25 bg-amber-500/10 text-amber-300/90"
                        : "border-emerald-400/25 bg-emerald-500/10 text-emerald-300/90"
                    }`}
                  >
                    <Calendar className="h-2.5 w-2.5" />
                    {scenario.offenseDate}
                  </span>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRunScenario({
                      prompt: scenario.prompt,
                      offenseDate: scenario.offenseDate,
                    });
                  }}
                  className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold transition-colors ${theme.cta}`}
                >
                  <span>{RUN_LABEL[language] ?? RUN_LABEL.en}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
