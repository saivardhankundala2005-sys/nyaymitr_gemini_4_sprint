import re
import json
import time
from functools import lru_cache
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from google.genai import types

from legal_sources import search_indian_kanoon, search_indian_legal_web


AGENT_DEFINITIONS = {
    "Legal Research Agent": {
        "short": "Research",
        "desc": "Searches Indian judgments, Bare Acts (BNS/BNSS/BSA/Constitution), and supporting precedents with verified citations.",
        "directive": (
            "Search the provided statutory passages, precedents, and live legal references. "
            "Provide a structured answer with: 1) Applicable Statutory Provisions (cite [SOURCE_N]), "
            "2) Relevant Precedents, 3) Plain-Language Synthesis, and 4) Next Research Steps."
        ),
    },
    "Case Analyzer": {
        "short": "Analyzer",
        "desc": "Extracts case facts and legal issues, identifies strengths & weaknesses, and highlights missing evidence.",
        "directive": (
            "Act as a Senior Litigation Strategist. Clearly separate EXTRACTED FACTS (from documents/record) "
            "from AI-GENERATED INFERENCES. Cover: Legal Issues, Applicable Provisions, Strengths, Weaknesses, "
            "Missing Evidence, and Strategic Recommendations."
        ),
    },
    "Counter-Argument Agent": {
        "short": "Counter-Args",
        "desc": "Generates opposing arguments, stress-tests legal positions, and suggests rebuttals backed by authorities.",
        "directive": (
            "Act as Opposing Counsel and Rebuttal Strategist. Identify each claim, evaluate its vulnerability, "
            "present the strongest opposing argument, and provide a grounded rebuttal citing [SOURCE_N] or precedents."
        ),
    },
    "Legal Drafting Agent": {
        "short": "Drafting",
        "desc": "Drafts legal notices, petitions, affidavits, written statements, and structured Indian pleadings.",
        "directive": (
            "Draft a formal, structured Indian legal document with standard court/notice formatting, "
            "clear placeholders ([Name], [Address], [Date], [Court]), and relevant statutory references. "
            "Include a brief verification notice reminding that human advocate review is required before filing."
        ),
    },
    "Authority Verification Agent": {
        "short": "Authority",
        "desc": "Verifies citations, checks court/year details, and distinguishes verified authorities from unverified references.",
        "directive": (
            "Verify the cited judgments and statutory provisions against the retrieved context and IPC/CrPC/IEA -> BNS/BNSS/BSA transitions. "
            "Explicitly separate VERIFIED AUTHORITIES (confirmed in retrieved sources) from UNVERIFIED / REQUIRES EXTERNAL CHECK references."
        ),
    },
    "Chronology Agent": {
        "short": "Chronology",
        "desc": "Extracts dates and legal events from filings or descriptions and arranges them chronologically.",
        "directive": (
            "Extract every material date and event into a clean Markdown table with columns: "
            "| Date | Event | Source / Basis | Legal Significance |. Order strictly chronologically."
        ),
    },
    "Statutory Crosswalk Agent": {
        "short": "Crosswalk",
        "desc": "Maps legacy IPC/CrPC/IEA sections to BNS/BNSS/BSA and explains transitional applicability.",
        "directive": (
            "Map all mentioned IPC, CrPC, and Indian Evidence Act provisions to their corresponding BNS, BNSS, and BSA sections. "
            "Clearly distinguish historical law (pre-July 1, 2024) from current law and highlight key substantive or procedural changes."
        ),
    },
}


# ---------------------------------------------------------------------------
# Statutory Crosswalk: IPC -> BNS, CrPC -> BNSS, IEA -> BSA
# ---------------------------------------------------------------------------
STATUTE_CROSSWALK = {
    ("ipc", "34"): ("BNS Section 3(5)", "Common intention"),
    ("ipc", "120b"): ("BNS Section 61", "Criminal conspiracy"),
    ("ipc", "302"): ("BNS Section 103", "Punishment for murder"),
    ("ipc", "304"): ("BNS Section 105", "Culpable homicide not amounting to murder"),
    ("ipc", "304a"): ("BNS Section 106", "Causing death by negligence"),
    ("ipc", "304b"): ("BNS Section 80", "Dowry death"),
    ("ipc", "306"): ("BNS Section 108", "Abetment of suicide"),
    ("ipc", "307"): ("BNS Section 109", "Attempt to murder"),
    ("ipc", "323"): ("BNS Section 115(2)", "Voluntarily causing hurt"),
    ("ipc", "325"): ("BNS Section 117(2)", "Voluntarily causing grievous hurt"),
    ("ipc", "354"): ("BNS Section 74", "Assault or criminal force to woman with intent to outrage modesty"),
    ("ipc", "376"): ("BNS Section 64", "Punishment for rape"),
    ("ipc", "379"): ("BNS Section 303(2)", "Theft"),
    ("ipc", "380"): ("BNS Section 305", "Theft in dwelling house"),
    ("ipc", "406"): ("BNS Section 316(2)", "Criminal breach of trust"),
    ("ipc", "420"): ("BNS Section 318(4)", "Cheating and dishonestly inducing delivery of property"),
    ("ipc", "468"): ("BNS Section 336(3)", "Forgery for purpose of cheating"),
    ("ipc", "498a"): ("BNS Section 85", "Cruelty by husband or relatives of husband"),
    ("ipc", "506"): ("BNS Section 351", "Criminal intimidation"),
    ("ipc", "509"): ("BNS Section 79", "Word, gesture or act intended to insult modesty of a woman"),
    ("crpc", "41"): ("BNSS Section 35", "When police may arrest without warrant"),
    ("crpc", "125"): ("BNSS Section 144", "Order for maintenance of wives, children and parents"),
    ("crpc", "154"): ("BNSS Section 173", "Information in cognizable cases (FIR / Zero-FIR / e-FIR)"),
    ("crpc", "156"): ("BNSS Section 175", "Police officer's power to investigate cognizable case"),
    ("crpc", "161"): ("BNSS Section 180", "Examination of witnesses by police"),
    ("crpc", "164"): ("BNSS Section 183", "Recording of confessions and statements"),
    ("crpc", "167"): ("BNSS Section 187", "Procedure when investigation cannot be completed in 24 hours"),
    ("crpc", "173"): ("BNSS Section 193", "Report of police officer on completion of investigation"),
    ("crpc", "437"): ("BNSS Section 480", "When bail may be taken in case of non-bailable offence"),
    ("crpc", "438"): ("BNSS Section 482", "Direction for grant of bail to person apprehending arrest (Anticipatory Bail)"),
    ("crpc", "439"): ("BNSS Section 483", "Special powers of High Court or Court of Session regarding bail"),
    ("crpc", "482"): ("BNSS Section 528", "Saving of inherent powers of High Court"),
    ("iea", "65b"): ("BSA Section 63", "Admissibility of electronic records"),
    ("iea", "45"): ("BSA Section 39", "Opinions of experts"),
    ("iea", "113b"): ("BSA Section 118", "Presumption as to dowry death"),
}


def detect_statute_crosswalks(query: str):
    q_lower = query.lower()
    matches, seen = [], set()
    for (code, sec), (new_sec, desc) in STATUTE_CROSSWALK.items():
        pattern = rf"(?:section|sec\.?|s\.?)\s*{re.escape(sec)}\b.*\b{code}\b|\b{code}\b.*?(?:section|sec\.?|s\.?)\s*{re.escape(sec)}\b"
        if re.search(pattern, q_lower):
            key = (code, sec)
            if key not in seen:
                seen.add(key)
                matches.append({
                    "legacy": f"{code.upper()} Section {sec.upper()}",
                    "modern": new_sec,
                    "description": desc,
                })
    return matches


def classify_query_intent(query: str):
    q = query.lower()
    if any(w in q for w in ("chronology", "list of dates", "timeline", "sequence of events")):
        return "Chronology Agent"
    if any(w in q for w in ("counter", "rebut", "opposing", "written statement", "weakness")):
        return "Counter-Argument Agent"
    if any(w in q for w in ("overruled", "good law", "authority check", "verify citation")):
        return "Authority Verification Agent"
    if any(w in q for w in ("draft", "notice", "petition", "affidavit", "plaint")):
        return "Legal Drafting Agent"
    if any(w in q for w in ("ipc", "crpc", "iea", "crosswalk", "corresponding bns")):
        return "Statutory Crosswalk Agent"
    return "Legal Research Agent"


def enhance_legal_prompt(client, raw_query: str, model_name: str, generate_fn):
    prompt = (
        "Rewrite this user query into a precise, structured Indian legal research instruction "
        "specifying the probable legal domain, relevant statutes (BNS/BNSS/BSA/Constitution/CPC/Contract Act), "
        "and key legal issues. Output only the enhanced query in 2-4 sentences, no emojis.\n\n"
        f"Original query: {raw_query}"
    )
    resp, _ = generate_fn(client, model_name, prompt)
    return resp.text.strip()


_EMBED_CACHE = {}
_WEB_CACHE = {}


def _retrieve_faiss(client, index, metadata, query, k=5):
    q_key = query[:400].strip().lower()
    if q_key in _EMBED_CACHE:
        vec = _EMBED_CACHE[q_key]
    else:
        response = client.models.embed_content(model="gemini-embedding-001", contents=query)
        vec = np.array([response.embeddings[0].values], dtype=np.float32)
        if len(_EMBED_CACHE) > 128:
            _EMBED_CACHE.clear()
        _EMBED_CACHE[q_key] = vec
    norm = np.linalg.norm(vec, axis=1, keepdims=True)
    normalized = vec / (norm + 1e-9)
    distances, indices = index.search(normalized, k)
    results = []
    for i in range(k):
        idx = indices[0][i]
        score = float(distances[0][i])
        if 0 <= idx < len(metadata):
            item = metadata[idx]
            results.append({
                "text": item["text"],
                "source": item["source"],
                "pages": item["pages"],
                "score": score,
            })
    return results


def _cached_web_search(query: str, max_results: int = 4):
    q_key = query[:180].strip().lower()
    if q_key in _WEB_CACHE:
        return _WEB_CACHE[q_key]
    res = search_indian_legal_web(query, max_results=max_results)
    if len(_WEB_CACHE) > 64:
        _WEB_CACHE.clear()
    _WEB_CACHE[q_key] = res
    return res


def compute_confidence_score(retrieved_docs, precedents, web_results, crosswalks):
    max_sim = max([d["score"] for d in retrieved_docs]) if retrieved_docs else 0.0
    avg_sim = sum([d["score"] for d in retrieved_docs]) / len(retrieved_docs) if retrieved_docs else 0.0
    retrieval_component = min(1.0, max(0.0, (max_sim * 0.65 + avg_sim * 0.35))) * 55.0
    source_component = min(20.0, len(retrieved_docs) * 4.0)
    external_component = min(15.0, (len(precedents) * 4.0) + (len(web_results) * 3.0))
    crosswalk_component = 10.0 if crosswalks else 5.0
    score = int(round(min(98.0, retrieval_component + source_component + external_component + crosswalk_component)))
    tier = "High" if score >= 75 else ("Medium" if score >= 52 else "Low")
    return score, tier


def _role_guidance(user_role: str) -> str:
    if user_role == "General Public":
        return "User Profile: General Public. Prioritize plain-language explanations, practical citizen steps, and clear procedural guidance."
    if user_role == "Law Student":
        return "User Profile: Law Student. Highlight legal principles, ratio decidendi, statutory interpretation, and doctrinal comparisons."
    return "User Profile: Practicing Lawyer. Prioritize precise statutory citations, procedural strategy, evidentiary burdens, and courtroom-ready structure."


def prepare_agentic_context(
    client,
    index,
    metadata,
    user_query,
    agent_name="Legal Research Agent",
    user_role="Lawyer",
    active_case=None,
    chat_history=None,
    ik_token="",
    enable_web_search=True,
    extracted_doc_summary=None,
    status_cb=None,
):
    """Run routing, crosswalks, and parallel retrieval with live status updates; return prompt, config, and metadata."""
    t0 = time.time()
    effective_query = user_query
    if extracted_doc_summary:
        effective_query = f"{user_query}\n\n[Attached Document Context]: {extracted_doc_summary}"

    if status_cb:
        status_cb("Routing legal intent...")
    detected_intent = classify_query_intent(effective_query)

    # Carry forward prior user turns & crosswalks for follow-up retrieval
    prior_user_context = ""
    if chat_history:
        recent_user_msgs = [m["content"] for m in chat_history if m.get("role") == "user"][-2:]
        if recent_user_msgs:
            prior_user_context = " ".join(recent_user_msgs)

    crosswalks = detect_statute_crosswalks(f"{prior_user_context} {effective_query}".strip())
    search_query = f"{prior_user_context} {effective_query}".strip() if prior_user_context else effective_query
    if crosswalks:
        if status_cb:
            status_cb("Mapping BNS / BNSS crosswalks...")
        cw_terms = " ".join([f"{c['modern']} {c['description']}" for c in crosswalks])
        search_query = f"{search_query} {cw_terms}"

    if status_cb:
        status_cb("Searching statutes & precedents...")
    retrieved_docs, precedents, web_results = [], [], []
    with ThreadPoolExecutor(max_workers=3) as pool:
        fut_faiss = pool.submit(_retrieve_faiss, client, index, metadata, search_query, 5)
        fut_ik = pool.submit(search_indian_kanoon, effective_query[:200], ik_token, 4) if ik_token else None
        fut_web = pool.submit(_cached_web_search, effective_query[:180], 4) if enable_web_search else None

        try:
            retrieved_docs = fut_faiss.result(timeout=10)
        except Exception:
            retrieved_docs = []
        if fut_ik:
            try:
                precedents, _ = fut_ik.result(timeout=6)
            except Exception:
                precedents = []
        if fut_web:
            try:
                web_results = fut_web.result(timeout=5)
            except Exception:
                web_results = []

    context_parts = []
    if crosswalks:
        cw_lines = [f"- {c['legacy']} -> {c['modern']} ({c['description']})" for c in crosswalks]
        context_parts.append("STATUTORY CROSSWALK:\n" + "\n".join(cw_lines))
    for i, d in enumerate(retrieved_docs):
        context_parts.append(f"[SOURCE_{i+1}] {d['source']} (Pages {d['pages']}, Sim {d['score']:.3f}):\n{d['text']}")
    for j, p in enumerate(precedents):
        context_parts.append(f"[PRECEDENT_{j+1}] {p['title']} ({p['docsource']} {p['publishdate']}): {p.get('headline', '')}")
    for k, w in enumerate(web_results):
        context_parts.append(f"[WEB_{k+1}] {w['title']} ({w['url']}): {w.get('snippet', '')}")

    case_ctx = ""
    if active_case:
        case_ctx = (
            f"Active Case: {active_case['title']} ({active_case.get('case_number', '')}, "
            f"{active_case.get('case_type', '')}, Court: {active_case.get('court', '')}). "
            f"Summary: {active_case.get('description', '')}"
        )

    history_block = ""
    if chat_history:
        history_block = "\n".join([f"{m['role'].upper()}: {m['content'][:1500]}" for m in chat_history[-10:]])

    agent_info = AGENT_DEFINITIONS.get(agent_name, AGENT_DEFINITIONS["Legal Research Agent"])
    system_instruction = (
        "You are NyayaMitra, a production Indian LegalTech AI assistant. "
        "Respond in the SAME language as the user's query. Do NOT use emojis. "
        "Maintain full conversational continuity: use Conversation History and any Attached Document Context "
        "to answer follow-up questions directly without asking the user to repeat prior facts. "
        f"{_role_guidance(user_role)} "
        f"Active Agent: {agent_name} (Auto-detected intent: {detected_intent}). "
        f"{agent_info['directive']} "
        "Ground every statutory citation in [SOURCE_N], [PRECEDENT_N], and [WEB_N]. Never fabricate citations."
    )

    prompt = (
        f"{case_ctx}\n\nConversation History:\n{history_block}\n\n"
        f"User Query:\n{effective_query}\n\nRetrieved Context:\n" + "\n\n".join(context_parts)
    )
    config = types.GenerateContentConfig(system_instruction=system_instruction, temperature=0.15)
    conf_score, conf_tier = compute_confidence_score(retrieved_docs, precedents, web_results, crosswalks)

    return {
        "prompt": prompt,
        "config": config,
        "agent": agent_name,
        "intent": detected_intent,
        "crosswalks": crosswalks,
        "retrieved_docs": retrieved_docs,
        "precedents": precedents,
        "web_results": web_results,
        "confidence_score": conf_score,
        "confidence_tier": conf_tier,
        "start_time": t0,
    }


def run_agentic_pipeline(
    client,
    index,
    metadata,
    user_query,
    agent_name="Legal Research Agent",
    user_role="Lawyer",
    active_case=None,
    chat_history=None,
    ik_token="",
    enable_web_search=True,
    model_name="gemini-4-hydrogen",
    generate_fn=None,
    extracted_doc_summary=None,
):
    t0 = time.time()
    effective_query = user_query
    if extracted_doc_summary:
        effective_query = f"{user_query}\n\n[Attached Document Context]: {extracted_doc_summary}"

    detected_intent = classify_query_intent(effective_query)
    crosswalks = detect_statute_crosswalks(effective_query)
    search_query = effective_query
    if crosswalks:
        cw_terms = " ".join([f"{c['modern']} {c['description']}" for c in crosswalks])
        search_query = f"{effective_query} {cw_terms}"

    retrieved_docs, precedents, web_results = [], [], []
    with ThreadPoolExecutor(max_workers=3) as pool:
        fut_faiss = pool.submit(_retrieve_faiss, client, index, metadata, search_query, 5)
        fut_ik = pool.submit(search_indian_kanoon, effective_query[:200], ik_token, 4) if ik_token else None
        fut_web = pool.submit(_cached_web_search, effective_query[:180], 4) if enable_web_search else None

        try:
            retrieved_docs = fut_faiss.result(timeout=10)
        except Exception:
            retrieved_docs = []
        if fut_ik:
            try:
                precedents, _ = fut_ik.result(timeout=6)
            except Exception:
                precedents = []
        if fut_web:
            try:
                web_results = fut_web.result(timeout=5)
            except Exception:
                web_results = []

    context_parts = []
    if crosswalks:
        cw_lines = [f"- {c['legacy']} -> {c['modern']} ({c['description']})" for c in crosswalks]
        context_parts.append("STATUTORY CROSSWALK:\n" + "\n".join(cw_lines))
    for i, d in enumerate(retrieved_docs):
        context_parts.append(f"[SOURCE_{i+1}] {d['source']} (Pages {d['pages']}, Sim {d['score']:.3f}):\n{d['text']}")
    for j, p in enumerate(precedents):
        context_parts.append(f"[PRECEDENT_{j+1}] {p['title']} ({p['docsource']} {p['publishdate']}): {p.get('headline', '')}")
    for k, w in enumerate(web_results):
        context_parts.append(f"[WEB_{k+1}] {w['title']} ({w['url']}): {w.get('snippet', '')}")

    case_ctx = ""
    if active_case:
        case_ctx = (
            f"Active Case: {active_case['title']} ({active_case.get('case_number', '')}, "
            f"{active_case.get('case_type', '')}, Court: {active_case.get('court', '')}). "
            f"Summary: {active_case.get('description', '')}"
        )

    history_block = ""
    if chat_history:
        history_block = "\n".join([f"{m['role'].upper()}: {m['content'][:1500]}" for m in chat_history[-10:]])

    agent_info = AGENT_DEFINITIONS.get(agent_name, AGENT_DEFINITIONS["Legal Research Agent"])
    system_instruction = (
        "You are NyayaMitra, a production Indian LegalTech AI assistant. "
        "Respond in the SAME language as the user's query. Do NOT use emojis. "
        "Maintain full conversational continuity: use Conversation History and any Attached Document Context "
        "to answer follow-up questions directly without asking the user to repeat prior facts. "
        f"{_role_guidance(user_role)} "
        f"Active Agent: {agent_name} (Auto-detected intent: {detected_intent}). "
        f"{agent_info['directive']} "
        "Ground every statutory citation in [SOURCE_N], [PRECEDENT_N], and [WEB_N]. Never fabricate citations."
    )

    prompt = (
        f"{case_ctx}\n\nConversation History:\n{history_block}\n\n"
        f"User Query:\n{effective_query}\n\nRetrieved Context:\n" + "\n\n".join(context_parts)
    )

    config = types.GenerateContentConfig(system_instruction=system_instruction, temperature=0.15)
    response, used_model = generate_fn(client, model_name, prompt, config=config)

    conf_score, conf_tier = compute_confidence_score(retrieved_docs, precedents, web_results, crosswalks)
    elapsed = round(time.time() - t0, 2)

    return {
        "answer": response.text,
        "agent": agent_name,
        "intent": detected_intent,
        "crosswalks": crosswalks,
        "retrieved_docs": retrieved_docs,
        "precedents": precedents,
        "web_results": web_results,
        "extracted_summary": extracted_doc_summary,
        "confidence_score": conf_score,
        "confidence_tier": conf_tier,
        "used_model": used_model,
        "elapsed_sec": elapsed,
    }


def generate_structured_case_analysis(client, case_obj, model_name, generate_fn):
    """Generate structured 10-part Case Analysis distinguishing Extracted Facts vs AI Inferences."""
    docs_text = "\n\n".join(
        [f"[Doc: {d['name']}]\n{d.get('text', '')[:3000]}" for d in case_obj.get("documents", [])]
    )
    prompt = f"""
Analyze this Indian legal matter and return a structured JSON object with these exact keys:
- "extracted_facts": list of strings (facts directly from case description or documents)
- "legal_issues": list of strings
- "applicable_provisions": list of strings (BNS/BNSS/BSA/Constitution/CPC/other Indian statutes)
- "petitioner_arguments": list of strings (AI-inferred)
- "respondent_arguments": list of strings (AI-inferred)
- "relevant_precedents": list of strings
- "strengths": list of strings (AI-inferred)
- "weaknesses": list of strings (AI-inferred)
- "missing_evidence": list of strings (AI-inferred)
- "counterarguments": list of strings (AI-inferred)

Return ONLY valid JSON, no markdown code fences.

Case Title: {case_obj['title']}
Case Type: {case_obj.get('case_type', '')}
Court: {case_obj.get('court', '')}
Petitioner: {case_obj.get('petitioner', '')}
Respondent: {case_obj.get('respondent', '')}
Description: {case_obj.get('description', '')}
Documents Text:
{docs_text or 'No documents uploaded yet.'}
"""
    resp, _ = generate_fn(client, model_name, prompt)
    raw = resp.text.strip()
    raw = re.sub(r"^```json\s*|\s*```$", "", raw, flags=re.DOTALL).strip()
    try:
        return json.loads(raw)
    except Exception:
        return {"extracted_facts": [raw], "legal_issues": [], "applicable_provisions": []}


def extract_structured_chronology(client, case_obj, model_name, generate_fn):
    """Extract chronological dates/events from case description & uploaded documents."""
    docs_text = "\n\n".join(
        [f"[Source: {d['name']}]\n{d.get('text', '')[:3500]}" for d in case_obj.get("documents", [])]
    )
    prompt = f"""
Extract all dated events from this case record and documents.
Return ONLY a valid JSON array of objects, each with keys: "date", "event", "source", "page".
Order chronologically. No markdown code fences.

Case Title: {case_obj['title']}
Description: {case_obj.get('description', '')}
Next Hearing: {case_obj.get('next_hearing', '')}
Documents:
{docs_text or 'None'}
"""
    resp, _ = generate_fn(client, model_name, prompt)
    raw = resp.text.strip()
    raw = re.sub(r"^```json\s*|\s*```$", "", raw, flags=re.DOTALL).strip()
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            return data
    except Exception:
        pass
    return []
