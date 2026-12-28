export type LanguageCode = "en" | "hi" | "te" | "ta";

export type ModelId = "gemini-helium" | "gemini-4-neon";

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  shortLabel: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: "en", label: "English", nativeLabel: "English", shortLabel: "EN" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", shortLabel: "हिं" },
  { code: "te", label: "Telugu", nativeLabel: "తెలుగు", shortLabel: "తె" },
  { code: "ta", label: "Tamil", nativeLabel: "தமிழ்", shortLabel: "த" },
];

export const MODEL_OPTIONS: { id: ModelId; label: string; description: string }[] = [
  {
    id: "gemini-helium",
    label: "Gemini Helium",
    description: "Fast, low-latency civic-legal reasoning",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    description: "Deep statutory analysis & complex citations",
  },
];

export interface TranslationDictionary {
  brandName: string;
  brandTagline: string;
  verifiedBadge: string;
  disclaimer: string;
  disclaimerShort: string;
  nav: {
    ask: string;
    fir: string;
    toolkit: string;
    predict: string;
    tracker: string;
    cases: string;
    citizenMode: string;
    advocateMode: string;
  };
  actions: {
    settings: string;
    save: string;
    cancel: string;
    clear: string;
    close: string;
    send: string;
    upload: string;
    analyze: string;
    downloadPdf: string;
    startVoice: string;
    stopVoice: string;
    search: string;
    trackCase: string;
    newCase: string;
    delete: string;
    copy: string;
  };
  settings: {
    title: string;
    subtitle: string;
    languageLabel: string;
    modelLabel: string;
    byokLabel: string;
    byokPlaceholder: string;
    byokHint: string;
    byokActive: string;
    userIdLabel: string;
    userIdHint: string;
    savedToast: string;
  };
  pages: {
    ask: {
      title: string;
      subtitle: string;
      badge: string;
      placeholder: string;
    };
    fir: {
      title: string;
      subtitle: string;
      badge: string;
    };
    toolkit: {
      title: string;
      subtitle: string;
      badge: string;
    };
    predict: {
      title: string;
      subtitle: string;
      badge: string;
    };
    tracker: {
      title: string;
      subtitle: string;
      badge: string;
    };
    cases: {
      title: string;
      subtitle: string;
      badge: string;
    };
  };
  common: {
    loading: string;
    errorGeneric: string;
    verifiedCitation: string;
    bnsCrosswalk: string;
    readyForWave3: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationDictionary> = {
  en: {
    brandName: "NyayaMitra AI",
    brandTagline: "Indian Civic-Legal Intelligence",
    verifiedBadge: "Verified Statutes",
    disclaimer:
      "Legal Information, Not Legal Advice — Not a substitute for an enrolled Advocate under the Advocates Act, 1961.",
    disclaimerShort: "Legal Information, Not Legal Advice (Advocates Act, 1961)",
    nav: {
      ask: "Ask & Voice",
      fir: "FIR & Notice Studio",
      toolkit: "Legal Toolkit",
      predict: "Outcome Engine",
      tracker: "Case Tracker",
      cases: "My Cases",
      citizenMode: "Citizen",
      advocateMode: "Advocate",
    },
    actions: {
      settings: "Settings",
      save: "Save Changes",
      cancel: "Cancel",
      clear: "Clear",
      close: "Close",
      send: "Send",
      upload: "Upload Document",
      analyze: "Analyze",
      downloadPdf: "Download Bilingual PDF",
      startVoice: "Start Voice",
      stopVoice: "Stop Voice",
      search: "Search",
      trackCase: "Track Case",
      newCase: "New Case",
      delete: "Delete",
      copy: "Copy",
    },
    settings: {
      title: "Copilot & Workspace Settings",
      subtitle: "Configure language, Gemini model, and optional session API key.",
      languageLabel: "Interface & Response Language",
      modelLabel: "Gemini Legal Model",
      byokLabel: "Bring Your Own Gemini API Key (Optional)",
      byokPlaceholder: "AIza... (stored only in this browser session)",
      byokHint:
        "Stored strictly in sessionStorage and forwarded via X-Gemini-Api-Key header. Cleared automatically when you close this tab.",
      byokActive: "Custom session key active",
      userIdLabel: "Demo Workspace ID",
      userIdHint: "Persisted locally to isolate your saved cases and tracked CNRs.",
      savedToast: "Settings updated",
    },
    pages: {
      ask: {
        title: "Ask & Voice Legal Copilot",
        subtitle:
          "Query Indian statutes (BNS, BNSS, BSA, IPC, CrPC, Constitution) with verified citations and real-time multilingual voice.",
        badge: "BNS / BNSS / BSA Grounded",
        placeholder: "Ask a legal question in English, हिन्दी, తెలుగు, or தமிழ்...",
      },
      fir: {
        title: "FIR & Legal Notice OCR Studio",
        subtitle:
          "Upload FIRs, police notices, or summons for structured section extraction, IPC-to-BNS crosswalk, and bilingual PDF reports.",
        badge: "Vision OCR + Crosswalk",
      },
      toolkit: {
        title: "Indian Legal Toolkit",
        subtitle:
          "Draft RTI applications & legal notices, generate BSA Section 63 certificates, calculate limitation deadlines, scan contracts, and check NALSA free legal aid.",
        badge: "5-in-1 Civic-Legal Suite",
      },
      predict: {
        title: "Outcome & Duration Estimation Engine",
        subtitle:
          "Estimate procedural timelines, bail likelihood factors, and court stage milestones across Indian courts.",
        badge: "Procedural Analytics",
      },
      tracker: {
        title: "Live Case Tracker & Court News",
        subtitle:
          "Decode 16-digit eCourts CNR numbers, extract order timelines, and follow verified Indian court updates.",
        badge: "eCourts CNR + News",
      },
      cases: {
        title: "My Cases Workspace",
        subtitle:
          "Manage your saved legal matters, FIR analyses, tracked CNRs, and bilingual briefs in one private dossier.",
        badge: "Personal Dossier",
      },
    },
    common: {
      loading: "Loading...",
      errorGeneric: "Something went wrong. Please try again.",
      verifiedCitation: "Verified Citation",
      bnsCrosswalk: "IPC → BNS Crosswalk",
      readyForWave3: "Shell initialized — full interactive studio module connects here.",
    },
  },
  hi: {
    brandName: "न्यायमित्र AI",
    brandTagline: "भारतीय नागरिक-विधिक सहायता",
    verifiedBadge: "सत्यापित अधिनियम",
    disclaimer:
      "कानूनी जानकारी, कानूनी सलाह नहीं — यह अधिवक्ता अधिनियम, 1961 के तहत नामांकित अधिवक्ता का विकल्प नहीं है।",
    disclaimerShort: "कानूनी जानकारी, कानूनी सलाह नहीं (अधिवक्ता अधिनियम, 1961)",
    nav: {
      ask: "पूछें और वॉइस",
      fir: "FIR व नोटिस स्टूडियो",
      toolkit: "लीगल टूलकिट",
      predict: "परिणाम व अवधि",
      tracker: "केस ट्रैकर",
      cases: "मेरे मामले",
      citizenMode: "नागरिक",
      advocateMode: "अधिवक्ता",
    },
    actions: {
      settings: "सेटिंग्स",
      save: "सहेजें",
      cancel: "रद्द करें",
      clear: "साफ़ करें",
      close: "बंद करें",
      send: "भेजें",
      upload: "दस्तावेज़ अपलोड करें",
      analyze: "विश्लेषण करें",
      downloadPdf: "द्विभाषी PDF डाउनलोड करें",
      startVoice: "वॉइस शुरू करें",
      stopVoice: "वॉइस रोकें",
      search: "खोजें",
      trackCase: "केस ट्रैक करें",
      newCase: "नया मामला",
      delete: "हटाएँ",
      copy: "कॉपी करें",
    },
    settings: {
      title: "कोपायलट और कार्यक्षेत्र सेटिंग्स",
      subtitle: "भाषा, Gemini मॉडल और वैकल्पिक सत्र API कुंजी कॉन्फ़िगर करें।",
      languageLabel: "इंटरफ़ेस और उत्तर भाषा",
      modelLabel: "Gemini विधिक मॉडल",
      byokLabel: "अपनी Gemini API कुंजी जोड़ें (वैकल्पिक)",
      byokPlaceholder: "AIza... (केवल इस ब्राउज़र सत्र में संग्रहीत)",
      byokHint:
        "केवल sessionStorage में सहेजा जाता है और X-Gemini-Api-Key हेडर द्वारा भेजा जाता है। टैब बंद करने पर स्वतः हट जाता है।",
      byokActive: "कस्टम सत्र कुंजी सक्रिय",
      userIdLabel: "डेमो कार्यक्षेत्र ID",
      userIdHint: "आपके सहेजे गए मामलों को अलग रखने के लिए स्थानीय रूप से सहेजा गया।",
      savedToast: "सेटिंग्स सहेजी गईं",
    },
    pages: {
      ask: {
        title: "विधिक प्रश्न और वॉइस कोपायलट",
        subtitle:
          "सत्यापित संदर्भों और बहुभाषी वॉइस के साथ भारतीय कानून (BNS, BNSS, BSA, IPC, संविधान) पर प्रश्न पूछें।",
        badge: "BNS / BNSS / BSA आधारित",
        placeholder: "अंग्रेज़ी, हिन्दी, తెలుగు, या தமிழ் में कानूनी प्रश्न पूछें...",
      },
      fir: {
        title: "FIR और कानूनी नोटिस OCR स्टूडियो",
        subtitle:
          "धाराओं के निष्कर्षण, IPC-से-BNS मिलान और द्विभाषी PDF रिपोर्ट के लिए FIR या नोटिस अपलोड करें।",
        badge: "विज़न OCR + क्रॉसवॉक",
      },
      toolkit: {
        title: "भारतीय लीगल टूलकिट",
        subtitle:
          "RTI व कानूनी नोटिस ड्राफ्ट करें, BSA धारा 63 प्रमाणपत्र बनाएँ, समय-सीमा गणना करें, अनुबंध स्कैन करें और NALSA पात्रता जाँचें।",
        badge: "5-इन-1 विधिक सूट",
      },
      predict: {
        title: "परिणाम और अवधि अनुमान इंजन",
        subtitle:
          "भारतीय न्यायालयों में प्रक्रियात्मक समयसीमा, ज़मानत कारकों और सुनवाई चरणों का अनुमान लगाएँ।",
        badge: "प्रक्रियात्मक विश्लेषण",
      },
      tracker: {
        title: "लाइव केस ट्रैकर और कोर्ट समाचार",
        subtitle:
          "16-अंकीय eCourts CNR नंबर डिकोड करें, आदेश समयरेखा निकालें और न्यायालय समाचार देखें।",
        badge: "eCourts CNR + समाचार",
      },
      cases: {
        title: "मेरे मामलों का कार्यक्षेत्र",
        subtitle:
          "अपने सहेजे गए कानूनी मामले, FIR विश्लेषण और ट्रैक किए गए CNR एक ही स्थान पर प्रबंधित करें।",
        badge: "व्यक्तिगत डोज़ियर",
      },
    },
    common: {
      loading: "लोड हो रहा है...",
      errorGeneric: "कुछ गलत हो गया। कृपया पुनः प्रयास करें।",
      verifiedCitation: "सत्यापित संदर्भ",
      bnsCrosswalk: "IPC → BNS मिलान",
      readyForWave3: "शेल तैयार है — पूर्ण इंटरैक्टिव स्टूडियो यहाँ जुड़ेगा।",
    },
  },
  te: {
    brandName: "న్యాయమిత్ర AI",
    brandTagline: "భారతీయ పౌర-న్యాయ సహాయకుడు",
    verifiedBadge: "ధృవీకరించబడిన చట్టాలు",
    disclaimer:
      "చట్టపరమైన సమాచారం మాత్రమే, న్యాయ సలహా కాదు — ఇది అడ్వకేట్స్ యాక్ట్, 1961 కింద నమోదైన న్యాయవాదికి ప్రత్యామ్నాయం కాదు.",
    disclaimerShort: "చట్టపరమైన సమాచారం మాత్రమే, న్యాయ సలహా కాదు (అడ్వకేట్స్ యాక్ట్, 1961)",
    nav: {
      ask: "అడగండి & వాయిస్",
      fir: "FIR & నోటీసు స్టూడియో",
      toolkit: "లీగల్ టూల్‌కిట్",
      predict: "ఫలితం & వ్యవధి",
      tracker: "కేసు ట్రాకర్",
      cases: "నా కేసులు",
      citizenMode: "పౌరుడు",
      advocateMode: "న్యాయవాది",
    },
    actions: {
      settings: "సెట్టింగ్‌లు",
      save: "సేవ్ చేయండి",
      cancel: "రద్దు చేయండి",
      clear: "క్లియర్",
      close: "మూసివేయండి",
      send: "పంపండి",
      upload: "పత్రం అప్‌లోడ్ చేయండి",
      analyze: "విశ్లేషించండి",
      downloadPdf: "ద్విభాషా PDF డౌన్‌లోడ్",
      startVoice: "వాయిస్ ప్రారంభించండి",
      stopVoice: "వాయిస్ ఆపండి",
      search: "వెతకండి",
      trackCase: "కేసు ట్రాక్ చేయండి",
      newCase: "కొత్త కేసు",
      delete: "తొలగించండి",
      copy: "కాపీ",
    },
    settings: {
      title: "కోపైలట్ & వర్క్‌స్పేస్ సెట్టింగ్‌లు",
      subtitle: "భాష, Gemini మోడల్ మరియు ఐచ్ఛిక సెషన్ API కీని కాన్ఫిగర్ చేయండి.",
      languageLabel: "ఇంటర్‌ఫేస్ & సమాధాన భాష",
      modelLabel: "Gemini న్యాయ మోడల్",
      byokLabel: "మీ స్వంత Gemini API కీ (ఐచ్ఛికం)",
      byokPlaceholder: "AIza... (ఈ బ్రౌజర్ సెషన్‌లో మాత్రమే నిల్వ చేయబడుతుంది)",
      byokHint:
        "sessionStorage లో మాత్రమే నిల్వ చేయబడి X-Gemini-Api-Key హెడర్ ద్వారా పంపబడుతుంది.",
      byokActive: "కస్టమ్ సెషన్ కీ సక్రియంగా ఉంది",
      userIdLabel: "డెమో వర్క్‌స్పేస్ ID",
      userIdHint: "మీ సేవ్ చేసిన కేసులను వేరుగా ఉంచడానికి స్థానికంగా నిల్వ చేయబడింది.",
      savedToast: "సెట్టింగ్‌లు నవీకరించబడ్డాయి",
    },
    pages: {
      ask: {
        title: "న్యాయ ప్రశ్నలు & వాయిస్ కోపైలట్",
        subtitle:
          "ధృవీకరించబడిన ఉల్లేఖనాలతో భారతీయ చట్టాల (BNS, BNSS, BSA, IPC, రాజ్యాంగం) గురించి అడగండి.",
        badge: "BNS / BNSS / BSA ఆధారితం",
        placeholder: "ఇంగ్లీష్, हिन्दी, తెలుగు, లేదా தமிழ் లో న్యాయ ప్రశ్న అడగండి...",
      },
      fir: {
        title: "FIR & నోటీసు OCR స్టూడియో",
        subtitle:
          "సెక్షన్ల విశ్లేషణ, IPC-నుండి-BNS మార్పిడి మరియు ద్విభాషా PDF కోసం FIR లేదా నోటీసును అప్‌లోడ్ చేయండి.",
        badge: "విజన్ OCR + క్రాస్‌వాక్",
      },
      toolkit: {
        title: "భారతీయ లీగల్ టూల్‌కిట్",
        subtitle:
          "RTI & లీగల్ నోటీసులు డ్రాఫ్ట్ చేయండి, BSA సెక్షన్ 63 సర్టిఫికేట్ రూపొందించండి, లిమిటేషన్ గడువు లెక్కించండి, కాంట్రాక్టులు స్కాన్ చేయండి మరియు NALSA అర్హత తనిఖీ చేయండి.",
        badge: "5-ఇన్-1 న్యాయ సూట్",
      },
      predict: {
        title: "ఫలితం & వ్యవధి అంచనా ఇంజిన్",
        subtitle:
          "భారతీయ కోర్టులలో ప్రక్రియ సమయాలు, బెయిల్ అంశాలు మరియు దశలను అంచనా వేయండి.",
        badge: "ప్రక్రియ విశ్లేషణ",
      },
      tracker: {
        title: "లైవ్ కేసు ట్రాకర్ & కోర్టు వార్తలు",
        subtitle:
          "16-అంకెల eCourts CNR నంబర్లను డీకోడ్ చేయండి, ఆర్డర్ టైమ్‌లైన్‌లను పొందండి మరియు కోర్టు వార్తలు చూడండి.",
        badge: "eCourts CNR + వార్తలు",
      },
      cases: {
        title: "నా కేసుల వర్క్‌స్పేస్",
        subtitle:
          "మీ సేవ్ చేసిన కేసులు, FIR విశ్లేషణలు మరియు ట్రాక్ చేసిన CNR లను ఒకే చోట నిర్వహించండి.",
        badge: "వ్యక్తిగత డోసియర్",
      },
    },
    common: {
      loading: "లోడ్ అవుతోంది...",
      errorGeneric: "ఏదో తప్పు జరిగింది. దయచేసి మళ్ళీ ప్రయత్నించండి.",
      verifiedCitation: "ధృవీకరించబడిన ఉల్లేఖనం",
      bnsCrosswalk: "IPC → BNS మార్పిడి",
      readyForWave3: "షెల్ సిద్ధంగా ఉంది — పూర్తి ఇంటరాక్టివ్ స్టూడియో ఇక్కడ అనుసంధానించబడుతుంది.",
    },
  },
  ta: {
    brandName: "நியாயமித்ரா AI",
    brandTagline: "இந்திய குடிமை-சட்ட நுண்ணறிவு",
    verifiedBadge: "சரிபார்க்கப்பட்ட சட்டங்கள்",
    disclaimer:
      "சட்டத் தகவல் மட்டுமே, சட்ட ஆலோசனை அல்ல — இது வழக்கறிஞர்கள் சட்டம், 1961 இன் கீழ் பதிவுசெய்யப்பட்ட வழக்கறிஞருக்கு மாற்றாகாது.",
    disclaimerShort: "சட்டத் தகவல் மட்டுமே, சட்ட ஆலோசனை அல்ல (வழக்கறிஞர்கள் சட்டம், 1961)",
    nav: {
      ask: "கேள்வி & குரல்",
      fir: "FIR & நோட்டீஸ் ஸ்டுடியோ",
      toolkit: "சட்ட கருவிகள்",
      predict: "முடிவு & கால அளவு",
      tracker: "வழக்கு கண்காணிப்பு",
      cases: "என் வழக்குகள்",
      citizenMode: "குடிமகன்",
      advocateMode: "வழக்கறிஞர்",
    },
    actions: {
      settings: "அமைப்புகள்",
      save: "சேமி",
      cancel: "ரத்துசெய்",
      clear: "அழி",
      close: "மூடு",
      send: "அனுப்பு",
      upload: "ஆவணம் பதிவேற்று",
      analyze: "பகுப்பாய்வு செய்",
      downloadPdf: "இருமொழி PDF பதிவிறக்கு",
      startVoice: "குரல் தொடங்கு",
      stopVoice: "குரல் நிறுத்து",
      search: "தேடு",
      trackCase: "வழக்கை கண்காணி",
      newCase: "புதிய வழக்கு",
      delete: "நீக்கு",
      copy: "நகலெடு",
    },
    settings: {
      title: "கோபைலட் & பணியிட அமைப்புகள்",
      subtitle: "மொழி, Gemini மாதிரி மற்றும் விருப்ப அமர்வு API விசையை உள்ளமைக்கவும்.",
      languageLabel: "இடைமுகம் & பதில் மொழி",
      modelLabel: "Gemini சட்ட மாதிரி",
      byokLabel: "உங்கள் Gemini API விசை (விருப்பம்)",
      byokPlaceholder: "AIza... (இந்த உலாவி அமர்வில் மட்டுமே சேமிக்கப்படும்)",
      byokHint:
        "sessionStorage இல் மட்டுமே சேமிக்கப்பட்டு X-Gemini-Api-Key தலைப்பு வழியாக அனுப்பப்படும்.",
      byokActive: "தனிப்பயன் அமர்வு விசை செயலில் உள்ளது",
      userIdLabel: "டெமோ பணியிட ID",
      userIdHint: "உங்கள் சேமித்த வழக்குகளை தனியாக வைத்திருக்க உள்ளூரில் சேமிக்கப்பட்டது.",
      savedToast: "அமைப்புகள் புதுப்பிக்கப்பட்டன",
    },
    pages: {
      ask: {
        title: "சட்டக் கேள்வி & குரல் கோபைலட்",
        subtitle:
          "சரிபார்க்கப்பட்ட மேற்கோள்களுடன் இந்திய சட்டங்கள் (BNS, BNSS, BSA, IPC, அரசியலமைப்பு) பற்றி கேளுங்கள்.",
        badge: "BNS / BNSS / BSA அடிப்படை",
        placeholder: "ஆங்கிலம், हिन्दी, తెలుగు, அல்லது தமிழ் மொழியில் சட்டக் கேள்வி கேளுங்கள்...",
      },
      fir: {
        title: "FIR & சட்ட நோட்டீஸ் OCR ஸ்டுடியோ",
        subtitle:
          "பிரிவு பிரித்தெடுத்தல், IPC-லிருந்து-BNS மாற்றம் மற்றும் இருமொழி PDF க்காக FIR அல்லது நோட்டீஸ் பதிவேற்றவும்.",
        badge: "விஷன் OCR + மாற்றம்",
      },
      toolkit: {
        title: "இந்திய சட்ட கருவிகள்",
        subtitle:
          "RTI & சட்ட நோட்டீஸ்கள் வரைவு செய்யவும், BSA பிரிவு 63 சான்றிதழ் உருவாக்கவும், காலவரம்பு கணக்கிடவும், ஒப்பந்தங்களை ஸ்கேன் செய்யவும் மற்றும் NALSA தகுதியைச் சரிபார்க்கவும்.",
        badge: "5-இன்-1 சட்டத் தொகுப்பு",
      },
      predict: {
        title: "முடிவு & கால அளவு மதிப்பீட்டு இயந்திரம்",
        subtitle:
          "இந்திய நீதிமன்றங்களில் நடைமுறை கால அளவு, பிணை காரணிகள் மற்றும் கட்டங்களை மதிப்பிடுங்கள்.",
        badge: "நடைமுறை பகுப்பாய்வு",
      },
      tracker: {
        title: "நேரடி வழக்கு கண்காணிப்பு & நீதிமன்ற செய்திகள்",
        subtitle:
          "16-இலக்க eCourts CNR எண்களைப் பகுப்பாய்வு செய்து, உத்தரவு காலவரிசை மற்றும் நீதிமன்ற செய்திகளைப் பெறுங்கள்.",
        badge: "eCourts CNR + செய்திகள்",
      },
      cases: {
        title: "என் வழக்குகள் பணியிடம்",
        subtitle:
          "உங்கள் சேமித்த வழக்குகள், FIR பகுப்பாய்வுகள் மற்றும் கண்காணிக்கப்பட்ட CNR களை ஒரே இடத்தில் நிர்வகிக்கவும்.",
        badge: "தனிப்பட்ட கோப்பு",
      },
    },
    common: {
      loading: "ஏற்றப்படுகிறது...",
      errorGeneric: "ஏதோ தவறு நடந்துவிட்டது. மீண்டும் முயற்சிக்கவும்.",
      verifiedCitation: "சரிபார்க்கப்பட்ட மேற்கோள்",
      bnsCrosswalk: "IPC → BNS மாற்றம்",
      readyForWave3: "அடிப்படை தயார் — முழு ஊடாடும் ஸ்டுடியோ இங்கு இணைக்கப்படும்.",
    },
  },
};

export function getTranslations(lang: LanguageCode): TranslationDictionary {
  return TRANSLATIONS[lang] ?? TRANSLATIONS.en;
}
