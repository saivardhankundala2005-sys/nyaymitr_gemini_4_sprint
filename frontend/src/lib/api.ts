import type { LanguageCode, ModelId } from "@/lib/i18n";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface ApiAuthOptions {
  byokKey?: string;
  userId?: string;
  signal?: AbortSignal;
}

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ClarifyingQuestion {
  id: string;
  question: string;
  placeholder?: string;
  quick_options?: string[];
}

export interface CitationItem {
  act?: string;
  section?: string;
  title?: string;
  snippet?: string;
  verified?: boolean;
  source?: string;
  [key: string]: unknown;
}

export interface StreamChatRequest {
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  language?: LanguageCode;
  model?: ModelId;
  case_id?: string;
  persona_mode?: "citizen" | "advocate";
  conversation_id?: string;
  previous_interaction_id?: string;
  skip_clarification?: boolean;
  mode?: string;
  use_web_search?: boolean;
  incident_date?: string;
  stream?: boolean;
}

export type ChatRequest = StreamChatRequest;

export interface StreamChatCallbacks {
  onToken?: (token: string) => void;
  onCitations?: (citations: CitationItem[]) => void;
  onMeta?: (meta: Record<string, unknown>) => void;
  onDone?: () => void;
  onError?: (error: Error) => void;
}

export interface FirSectionMapping {
  old_act?: string;
  old_section?: string;
  new_act?: string;
  new_section?: string;
  offence?: string;
  bailable?: string;
  cognizable?: string;
  punishment?: string;
  [key: string]: unknown;
}

export interface FirAnalysisResponse {
  summary?: string;
  document_type?: string;
  fir_number?: string;
  police_station?: string;
  date?: string;
  regime?: string;
  jargon_glossary?: { term: string; meaning: string }[];
  sections?: FirSectionMapping[];
  immediate_steps?: string[];
  rights?: string[];
  warnings?: string[];
  raw_text?: string;
  [key: string]: unknown;
}

export interface LiveVoiceTokenResponse {
  token: string;
  model?: string;
  expires_at?: string;
  [key: string]: unknown;
}

export interface TranscribeResponse {
  text: string;
  language?: string;
  [key: string]: unknown;
}

export interface OutcomeEstimateRequest {
  case_type: string;
  court_level?: string;
  state?: string;
  sections?: string[];
  facts: string;
  stage?: string;
  language?: LanguageCode;
  model?: ModelId;
}

export interface OutcomeEstimateResponse {
  estimated_duration_months?: { min?: number; max?: number; median?: number };
  bail_outlook?: string;
  confidence?: string;
  key_factors?: string[];
  procedural_stages?: { stage: string; estimate?: string; notes?: string }[];
  citations?: CitationItem[];
  disclaimer?: string;
  [key: string]: unknown;
}

export interface CnrParseResponse {
  cnr: string;
  valid: boolean;
  state_code?: string;
  state_name?: string;
  district_code?: string;
  establishment_code?: string;
  case_number?: string;
  year?: string;
  ecourts_url?: string;
  [key: string]: unknown;
}

export interface TrackedCase {
  id?: string;
  cnr: string;
  title?: string;
  court?: string;
  stage?: string;
  next_hearing?: string;
  notes?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface CourtNewsItem {
  title: string;
  source?: string;
  published_at?: string;
  url?: string;
  summary?: string;
  court?: string;
  [key: string]: unknown;
}

export interface OrderTimelineEvent {
  date?: string;
  event: string;
  order_summary?: string;
  next_action?: string;
  [key: string]: unknown;
}

export interface OrderTimelineResponse {
  events: OrderTimelineEvent[];
  summary?: string;
  [key: string]: unknown;
}

export interface CaseRecord {
  id: string;
  user_id?: string;
  title: string;
  case_type?: string;
  cnr?: string;
  status?: string;
  summary?: string;
  sections?: string[];
  notes?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface CreateCaseRequest {
  title: string;
  case_type?: string;
  cnr?: string;
  status?: string;
  summary?: string;
  sections?: string[];
  notes?: string;
}

export interface CrosswalkItem {
  legacy_act?: string;
  legacy_section?: string;
  new_act?: string;
  new_section?: string;
  key_change?: string;
  ipc_section?: string;
  bns_section?: string;
  crpc_section?: string;
  bnss_section?: string;
  iea_section?: string;
  bsa_section?: string;
  title?: string;
  summary?: string;
  change_notes?: string;
  [key: string]: unknown;
}

function buildHeaders(
  opts?: ApiAuthOptions,
  extra?: Record<string, string>
): HeadersInit {
  const headers: Record<string, string> = {
    ...(extra ?? {}),
  };
  if (opts?.byokKey) {
    headers["X-Gemini-Api-Key"] = opts.byokKey;
  }
  if (opts?.userId) {
    headers["X-User-Id"] = opts.userId;
  }
  return headers;
}

async function parseErrorResponse(res: Response): Promise<Error> {
  let detail = `Request failed with status ${res.status}`;
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") {
      detail = data.detail;
    } else if (typeof data?.error === "string") {
      detail = data.error;
    } else if (typeof data?.message === "string") {
      detail = data.message;
    }
  } catch {
    try {
      const text = await res.text();
      if (text) detail = text;
    } catch {
      // ignore
    }
  }
  return new Error(detail);
}

/**
 * SSE streaming reader for POST /api/chat
 */
export async function streamChat(
  payload: StreamChatRequest,
  callbacks: StreamChatCallbacks = {},
  opts?: ApiAuthOptions
): Promise<string> {
  const res = await fetch(`${API_BASE_URL}/api/chat`, {
    method: "POST",
    headers: buildHeaders(opts, {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) {
    const err = await parseErrorResponse(res);
    callbacks.onError?.(err);
    throw err;
  }

  if (!res.body) {
    const fallbackText = await res.text();
    if (fallbackText) callbacks.onToken?.(fallbackText);
    callbacks.onDone?.();
    return fallbackText;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let fullText = "";

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) return;
    if (!line.startsWith("data:")) return;

    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === "[DONE]") {
      return;
    }

    try {
      const parsed = JSON.parse(dataStr);
      if (typeof parsed === "string") {
        fullText += parsed;
        callbacks.onToken?.(parsed);
        return;
      }
      if (parsed.error) {
        throw new Error(String(parsed.error));
      }
      if (Array.isArray(parsed.citations)) {
        callbacks.onCitations?.(parsed.citations);
      }
      const token =
        parsed.token ?? parsed.delta ?? parsed.text ?? parsed.content;
      if (typeof token === "string" && token.length > 0) {
        fullText += token;
        callbacks.onToken?.(token);
      }
      if (parsed.meta && typeof parsed.meta === "object") {
        callbacks.onMeta?.(parsed.meta);
      } else if (
        parsed.interaction_id !== undefined ||
        parsed.clarifying_questions !== undefined ||
        parsed.conversation_id !== undefined ||
        parsed.confidence !== undefined ||
        parsed.guardrails !== undefined ||
        parsed.regime !== undefined
      ) {
        callbacks.onMeta?.(parsed as Record<string, unknown>);
      }
    } catch (err) {
      if (err instanceof SyntaxError) {
        fullText += dataStr;
        callbacks.onToken?.(dataStr);
      } else {
        throw err;
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        processLine(line);
      }
    }
    if (buffer.trim()) {
      processLine(buffer);
    }
    callbacks.onDone?.();
    return fullText;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    callbacks.onError?.(error);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

/**
 * POST /api/fir/analyze (multipart/form-data or text)
 */
export async function analyzeFir(
  input: {
    file?: File | Blob;
    filename?: string;
    text?: string;
    language?: LanguageCode;
    model?: ModelId;
    redactPii?: boolean;
  },
  opts?: ApiAuthOptions
): Promise<FirAnalysisResponse> {
  const formData = new FormData();
  if (input.file) {
    formData.append(
      "file",
      input.file,
      input.filename || (input.file instanceof File ? input.file.name : "document.pdf")
    );
  }
  if (input.text) {
    formData.append("text", input.text);
  }
  if (input.language) {
    formData.append("language", input.language);
  }
  if (input.model) {
    formData.append("model", input.model);
  }
  const redactPii = input.redactPii ?? true;
  formData.append("redact_pii", String(redactPii));

  const res = await fetch(`${API_BASE_URL}/api/fir/analyze`, {
    method: "POST",
    headers: buildHeaders(opts),
    body: formData,
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as FirAnalysisResponse;
}

/**
 * POST /api/fir/pdf — returns a PDF Blob
 */
export async function downloadBilingualPdf(
  payload: {
    analysis: FirAnalysisResponse;
    language?: LanguageCode;
    title?: string;
  },
  opts?: ApiAuthOptions
): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/fir/pdf`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return await res.blob();
}

/**
 * POST /api/voice/live-token
 */
export async function getLiveVoiceToken(
  payload?: { language?: LanguageCode; model?: ModelId },
  opts?: ApiAuthOptions
): Promise<LiveVoiceTokenResponse> {
  const res = await fetch(`${API_BASE_URL}/api/voice/live-token`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload ?? {}),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as LiveVoiceTokenResponse;
}

/**
 * POST /api/voice/transcribe
 */
export async function transcribeAudio(
  audio: Blob | File,
  language?: LanguageCode,
  opts?: ApiAuthOptions
): Promise<TranscribeResponse> {
  const formData = new FormData();
  formData.append(
    "file",
    audio,
    audio instanceof File ? audio.name : "recording.webm"
  );
  if (language) {
    formData.append("language", language);
  }

  const res = await fetch(`${API_BASE_URL}/api/voice/transcribe`, {
    method: "POST",
    headers: buildHeaders(opts),
    body: formData,
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as TranscribeResponse;
}

/**
 * POST /api/voice/speak — returns audio Blob
 */
export async function speakText(
  payload: { text: string; language?: LanguageCode; voice?: string },
  opts?: ApiAuthOptions
): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/voice/speak`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return await res.blob();
}

/**
 * POST /api/outcome/estimate
 */
export async function estimateOutcome(
  payload: OutcomeEstimateRequest,
  opts?: ApiAuthOptions
): Promise<OutcomeEstimateResponse> {
  const res = await fetch(`${API_BASE_URL}/api/outcome/estimate`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as OutcomeEstimateResponse;
}

/**
 * POST /api/tracker/cnr
 */
export async function parseCnr(
  cnr: string,
  opts?: ApiAuthOptions
): Promise<CnrParseResponse> {
  const res = await fetch(`${API_BASE_URL}/api/tracker/cnr`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify({ cnr }),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as CnrParseResponse;
}

/**
 * GET /api/tracker/cases
 */
export async function getTrackedCases(
  opts?: ApiAuthOptions
): Promise<TrackedCase[]> {
  const res = await fetch(`${API_BASE_URL}/api/tracker/cases`, {
    method: "GET",
    headers: buildHeaders(opts),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  const data = await res.json();
  return Array.isArray(data) ? data : data.cases ?? [];
}

/**
 * GET /api/tracker/news
 */
export async function getCourtNews(
  query?: { topic?: string; limit?: number },
  opts?: ApiAuthOptions
): Promise<CourtNewsItem[]> {
  const params = new URLSearchParams();
  if (query?.topic) params.set("topic", query.topic);
  if (query?.limit) params.set("limit", String(query.limit));
  const qs = params.toString();

  const res = await fetch(
    `${API_BASE_URL}/api/tracker/news${qs ? `?${qs}` : ""}`,
    {
      method: "GET",
      headers: buildHeaders(opts),
      signal: opts?.signal,
    }
  );

  if (!res.ok) throw await parseErrorResponse(res);
  const data = await res.json();
  return Array.isArray(data) ? data : data.news ?? data.items ?? [];
}

/**
 * POST /api/tracker/timeline
 */
export async function extractOrderTimeline(
  input: {
    file?: File | Blob;
    text?: string;
    language?: LanguageCode;
    model?: ModelId;
  },
  opts?: ApiAuthOptions
): Promise<OrderTimelineResponse> {
  let body: BodyInit;
  let extraHeaders: Record<string, string> | undefined;

  if (input.file) {
    const formData = new FormData();
    formData.append(
      "file",
      input.file,
      input.file instanceof File ? input.file.name : "order.pdf"
    );
    if (input.text) formData.append("text", input.text);
    if (input.language) formData.append("language", input.language);
    if (input.model) formData.append("model", input.model);
    body = formData;
  } else {
    extraHeaders = { "Content-Type": "application/json" };
    body = JSON.stringify({
      text: input.text ?? "",
      language: input.language,
      model: input.model,
    });
  }

  const res = await fetch(`${API_BASE_URL}/api/tracker/timeline`, {
    method: "POST",
    headers: buildHeaders(opts, extraHeaders),
    body,
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as OrderTimelineResponse;
}

/**
 * GET /api/cases
 */
export async function getCases(opts?: ApiAuthOptions): Promise<CaseRecord[]> {
  const res = await fetch(`${API_BASE_URL}/api/cases`, {
    method: "GET",
    headers: buildHeaders(opts),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  const data = await res.json();
  return Array.isArray(data) ? data : data.cases ?? [];
}

/**
 * POST /api/cases
 */
export async function createCase(
  payload: CreateCaseRequest,
  opts?: ApiAuthOptions
): Promise<CaseRecord> {
  const res = await fetch(`${API_BASE_URL}/api/cases`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as CaseRecord;
}

/**
 * DELETE /api/cases/:id
 */
export async function deleteCase(
  caseId: string,
  opts?: ApiAuthOptions
): Promise<{ deleted: boolean; id?: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/cases/${encodeURIComponent(caseId)}`,
    {
      method: "DELETE",
      headers: buildHeaders(opts),
      signal: opts?.signal,
    }
  );

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as { deleted: boolean; id?: string };
}

/**
 * GET /api/crosswalk
 */
export async function searchCrosswalk(
  query: string,
  opts?: ApiAuthOptions
): Promise<CrosswalkItem[]> {
  const params = new URLSearchParams({ q: query });
  const res = await fetch(`${API_BASE_URL}/api/crosswalk?${params.toString()}`, {
    method: "GET",
    headers: buildHeaders(opts),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  const data = await res.json();
  const rawList: unknown[] = Array.isArray(data)
    ? data
    : data?.matches ?? data?.results ?? data?.items ?? [];

  return rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const legacyAct = typeof item.legacy_act === "string" ? item.legacy_act : undefined;
      const legacySection = item.legacy_section != null ? String(item.legacy_section) : undefined;
      const newAct = typeof item.new_act === "string" ? item.new_act : undefined;
      const newSection = item.new_section != null ? String(item.new_section) : undefined;
      const keyChange = typeof item.key_change === "string" ? item.key_change : undefined;

      const legacyActUpper = (legacyAct ?? "").toUpperCase();
      const newActUpper = (newAct ?? "").toUpperCase();

      return {
        ...item,
        legacy_act: legacyAct,
        legacy_section: legacySection,
        new_act: newAct,
        new_section: newSection,
        key_change: keyChange,
        old_code: item.old_code ?? legacyAct,
        old_section: item.old_section ?? legacySection,
        new_code: item.new_code ?? newAct,
        ipc_section:
          typeof item.ipc_section === "string"
            ? item.ipc_section
            : legacyActUpper.includes("IPC")
            ? legacySection
            : undefined,
        crpc_section:
          typeof item.crpc_section === "string"
            ? item.crpc_section
            : legacyActUpper.includes("CRPC")
            ? legacySection
            : undefined,
        iea_section:
          typeof item.iea_section === "string"
            ? item.iea_section
            : legacyActUpper.includes("IEA") || legacyActUpper.includes("EVIDENCE")
            ? legacySection
            : undefined,
        bns_section:
          typeof item.bns_section === "string"
            ? item.bns_section
            : newActUpper.includes("BNS") && !newActUpper.includes("BNSS")
            ? newSection
            : undefined,
        bnss_section:
          typeof item.bnss_section === "string"
            ? item.bnss_section
            : newActUpper.includes("BNSS")
            ? newSection
            : undefined,
        bsa_section:
          typeof item.bsa_section === "string"
            ? item.bsa_section
            : newActUpper.includes("BSA")
            ? newSection
            : undefined,
        change_notes:
          typeof item.change_notes === "string" ? item.change_notes : keyChange,
        summary:
          typeof item.summary === "string" ? item.summary : keyChange,
      } as CrosswalkItem;
    });
}

// ============================================================================
// Phase 2: Indian Legal Toolkit & Judgment Comparison Endpoints
// ============================================================================

export interface LegalDraftRequest {
  draft_type: string;
  facts: string;
  parties?: Record<string, string>;
  relief_sought?: string;
  language?: LanguageCode;
  persona_mode?: "citizen" | "advocate";
  model?: ModelId;
  [key: string]: unknown;
}

export interface LegalDraftResponse {
  draft_type?: string;
  title?: string;
  draft_text: string;
  sections_cited?: string[];
  filing_checklist?: string[];
  disclaimer?: string;
  [key: string]: unknown;
}

export interface DraftPdfRequest {
  title?: string;
  draft_text: string;
  draft_type?: string;
  language?: LanguageCode;
  [key: string]: unknown;
}

export interface Bsa63CertificateResponse {
  certificate_text?: string;
  sha256_hash?: string;
  filename?: string;
  file_size_bytes?: number;
  timestamp_utc?: string;
  device_details?: Record<string, unknown>;
  compliance_checks?: string[];
  statutory_basis?: string;
  [key: string]: unknown;
}

export interface Bsa63PdfRequest {
  certificate_text?: string;
  sha256_hash?: string;
  filename?: string;
  declarant_name?: string;
  device_description?: string;
  language?: LanguageCode;
  [key: string]: unknown;
}

export interface LimitationRequest {
  cause_of_action: string;
  incident_date: string;
  case_category?: string;
  language?: LanguageCode;
  [key: string]: unknown;
}

export interface LimitationResponse {
  cause_of_action?: string;
  incident_date?: string;
  limitation_period?: string;
  limitation_days?: number;
  deadline_date?: string;
  days_remaining?: number;
  is_expired?: boolean;
  status?: string;
  statutory_article?: string;
  act?: string;
  condonation_available?: boolean;
  notes?: string;
  [key: string]: unknown;
}

export interface ContractRedFlag {
  clause?: string;
  risk_level?: "high" | "medium" | "low" | string;
  issue?: string;
  statutory_reference?: string;
  suggested_revision?: string;
  [key: string]: unknown;
}

export interface ContractScanResponse {
  summary?: string;
  overall_risk_score?: number;
  risk_rating?: string;
  red_flags?: ContractRedFlag[];
  missing_protections?: string[];
  indian_law_notes?: string[];
  disclaimer?: string;
  [key: string]: unknown;
}

export interface NalsaAdrRequest {
  annual_income?: number;
  category?: string;
  dispute_type?: string;
  claim_amount?: number;
  state?: string;
  is_woman?: boolean;
  is_child?: boolean;
  is_sc_st?: boolean;
  is_disabled?: boolean;
  is_in_custody?: boolean;
  is_industrial_workman?: boolean;
  language?: LanguageCode;
  [key: string]: unknown;
}

export interface NalsaAdrResponse {
  eligible_free_legal_aid?: boolean;
  eligibility_grounds?: string[];
  nalsa_section?: string;
  recommended_adr?: string[];
  lok_adalat_eligible?: boolean;
  mediation_eligible?: boolean;
  helpline?: string;
  next_steps?: string[];
  [key: string]: unknown;
}

export interface JudgmentSearchItem {
  id?: string;
  case_id?: string;
  title?: string;
  case_name?: string;
  citation?: string;
  year?: number | string;
  court?: string;
  bench?: string;
  disposal_nature?: string;
  snippet?: string;
  summary?: string;
  score?: number;
  url?: string;
  [key: string]: unknown;
}

export interface JudgmentSearchResponse {
  query?: string;
  total?: number;
  results: JudgmentSearchItem[];
  [key: string]: unknown;
}

export interface JudgmentCompareRequest {
  judgments?: string[];
  judgment_ids?: string[];
  case_a?: string;
  case_b?: string;
  query?: string;
  focus?: string;
  language?: LanguageCode;
  model?: ModelId;
  [key: string]: unknown;
}

export interface JudgmentCompareResponse {
  summary?: string;
  comparison_matrix?: Record<string, unknown>[];
  key_similarities?: string[];
  key_differences?: string[];
  ratio_decidendi?: Record<string, string>;
  applicable_takeaways?: string[];
  [key: string]: unknown;
}

/**
 * POST /api/toolkit/draft
 */
export async function generateLegalDraft(
  payload: LegalDraftRequest,
  opts?: ApiAuthOptions
): Promise<LegalDraftResponse> {
  const res = await fetch(`${API_BASE_URL}/api/toolkit/draft`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as LegalDraftResponse;
}

/**
 * POST /api/toolkit/draft/pdf — returns a PDF Blob
 */
export async function downloadDraftPdf(
  payload: DraftPdfRequest,
  opts?: ApiAuthOptions
): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/toolkit/draft/pdf`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return await res.blob();
}

/**
 * POST /api/toolkit/bsa63 (multipart/form-data)
 */
export async function buildBsa63Certificate(
  formData: FormData,
  opts?: ApiAuthOptions
): Promise<Bsa63CertificateResponse> {
  const res = await fetch(`${API_BASE_URL}/api/toolkit/bsa63`, {
    method: "POST",
    headers: buildHeaders(opts),
    body: formData,
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as Bsa63CertificateResponse;
}

/**
 * POST /api/toolkit/bsa63/pdf — returns a PDF Blob
 */
export async function downloadBsa63Pdf(
  payload: Bsa63PdfRequest,
  opts?: ApiAuthOptions
): Promise<Blob> {
  const res = await fetch(`${API_BASE_URL}/api/toolkit/bsa63/pdf`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return await res.blob();
}

/**
 * POST /api/toolkit/limitation
 */
export async function calculateLimitation(
  payload: LimitationRequest,
  opts?: ApiAuthOptions
): Promise<LimitationResponse> {
  const res = await fetch(`${API_BASE_URL}/api/toolkit/limitation`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as LimitationResponse;
}

/**
 * POST /api/toolkit/contract-scan (multipart/form-data)
 */
export async function scanContract(
  formData: FormData,
  opts?: ApiAuthOptions
): Promise<ContractScanResponse> {
  const res = await fetch(`${API_BASE_URL}/api/toolkit/contract-scan`, {
    method: "POST",
    headers: buildHeaders(opts),
    body: formData,
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as ContractScanResponse;
}

/**
 * POST /api/toolkit/nalsa-check
 */
export async function checkNalsaAdr(
  payload: NalsaAdrRequest,
  opts?: ApiAuthOptions
): Promise<NalsaAdrResponse> {
  const res = await fetch(`${API_BASE_URL}/api/toolkit/nalsa-check`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as NalsaAdrResponse;
}

/**
 * GET /api/outcome/search?q=...&limit=...
 */
export async function searchJudgments(
  query: string,
  limit = 10,
  opts?: ApiAuthOptions
): Promise<JudgmentSearchResponse> {
  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
  });
  const res = await fetch(
    `${API_BASE_URL}/api/outcome/search?${params.toString()}`,
    {
      method: "GET",
      headers: buildHeaders(opts),
      signal: opts?.signal,
    }
  );

  if (!res.ok) throw await parseErrorResponse(res);
  const data = await res.json();
  if (Array.isArray(data)) {
    return { query, total: data.length, results: data as JudgmentSearchItem[] };
  }
  const results: JudgmentSearchItem[] =
    data?.results ?? data?.judgments ?? data?.matches ?? data?.items ?? [];
  return {
    ...data,
    query: data?.query ?? query,
    total: data?.total ?? results.length,
    results,
  } as JudgmentSearchResponse;
}

/**
 * POST /api/outcome/compare
 */
export async function compareJudgments(
  payload: JudgmentCompareRequest,
  opts?: ApiAuthOptions
): Promise<JudgmentCompareResponse> {
  const res = await fetch(`${API_BASE_URL}/api/outcome/compare`, {
    method: "POST",
    headers: buildHeaders(opts, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
    signal: opts?.signal,
  });

  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as JudgmentCompareResponse;
}
