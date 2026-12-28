import html
import uuid
from datetime import datetime, date
import streamlit as st

from storage import (
    save_workspace,
    extract_text_from_upload,
    export_pdf_bytes,
    export_docx_bytes,
)
from llm_providers import PROVIDERS, generate_brain_response
from agents import (
    AGENT_DEFINITIONS,
    STATUTE_CROSSWALK,
    run_agentic_pipeline,
    detect_statute_crosswalks,
)
from legal_sources import (
    OFFICIAL_PORTALS,
    CASE_TRENDS,
    search_indian_kanoon,
    search_indian_legal_web,
)
from views_workspace import render_case_workspace, get_active_case


def render_my_cases_page(ws, client, index, metadata, gen_fn, doc_fn):
    if st.session_state.get("open_case_ws"):
        render_case_workspace(ws, client, index, metadata, gen_fn, doc_fn)
        return

    h1, h2 = st.columns([3.5, 1])
    h1.subheader("My Cases")
    h1.caption("Select a matter to open its 8-tab Case Workspace or set it as the active dashboard context.")
    if h2.button("+ New Case", type="primary", use_container_width=True):
        st.session_state.nav_page = "New Case"
        st.rerun()

    filter_q = st.text_input("Filter cases", placeholder="Search by title, case number, court, or type...")
    cases = ws["cases"]
    if filter_q:
        ql = filter_q.lower()
        cases = [c for c in cases if ql in c["title"].lower() or ql in c.get("case_number", "").lower() or ql in c.get("court", "").lower()]

    if not cases:
        with st.container(border=True):
            st.markdown("**No cases yet**")
            st.caption("Create your first case to organize documents, chronology, legal research, and hearings.")
            if st.button("Create First Case", key="empty_new_case", type="primary"):
                st.session_state.nav_page = "New Case"
                st.rerun()
        return

    for c in cases:
        with st.container(border=True):
            c1, c2, c3 = st.columns([3.2, 1.1, 1.1])
            with c1:
                st.markdown(f"**{c['title']}**")
                st.caption(f"{c.get('case_number', '')} · {c.get('case_type', '')} · {c.get('court', '')} · Next Hearing: {c.get('next_hearing', 'TBD')}")
                st.write(c.get("description", "")[:160])
            with c2:
                if st.button("Open Workspace", key=f"open_ws_{c['id']}", type="primary", use_container_width=True):
                    ws["active_case_id"] = c["id"]
                    st.session_state.open_case_ws = True
                    save_workspace(ws)
                    st.rerun()
            with c3:
                is_act = c["id"] == ws.get("active_case_id")
                if st.button("Active" if is_act else "Set Active", key=f"act_c_{c['id']}", use_container_width=True):
                    ws["active_case_id"] = c["id"]
                    save_workspace(ws)
                    st.rerun()
                if len(ws["cases"]) > 1 and st.button("Delete", key=f"del_c_{c['id']}", use_container_width=True):
                    ws["cases"] = [x for x in ws["cases"] if x["id"] != c["id"]]
                    if is_act:
                        ws["active_case_id"] = ws["cases"][0]["id"]
                    save_workspace(ws)
                    st.rerun()


def render_new_case_page(ws):
    st.subheader("Create New Case")
    st.caption("Initialize a structured matter workspace with court details, parties, and initial hearing.")
    with st.form("create_new_case_form"):
        c1, c2 = st.columns(2)
        title = c1.text_input("Case Title *", placeholder="e.g. Verma vs. State of Karnataka")
        case_num = c2.text_input("Case Number / CNR", placeholder="e.g. W.P.(C) 412/2026")
        c3, c4 = st.columns(2)
        court = c3.text_input("Court *", placeholder="e.g. Karnataka High Court")
        juris = c4.text_input("Jurisdiction", placeholder="e.g. Writ / Criminal / Civil")
        c5, c6 = st.columns(2)
        pet = c5.text_input("Petitioner / Plaintiff")
        resp = c6.text_input("Respondent / Defendant")
        c7, c8, c9 = st.columns(3)
        ctype = c7.selectbox("Case Type", ["Criminal Appeal", "Civil Appeal", "Writ Petition", "Consumer Complaint", "Family Matter", "Commercial Suit"])
        status = c8.selectbox("Status", ["Active", "Pending", "Reserved for Judgment"])
        hearing = c9.date_input("Next Hearing", value=date.today())
        adv = st.text_input("Advocates")
        desc = st.text_area("Case Description & Core Issues", height=110)

        if st.form_submit_button("Create Case & Open Workspace", type="primary"):
            if not title.strip():
                st.error("Case Title is required.")
            else:
                new_case = {
                    "id": f"case-{str(uuid.uuid4())[:6]}",
                    "title": title.strip(),
                    "case_number": case_num.strip() or "Pending",
                    "citation": case_num.strip() or "Pending",
                    "court": court.strip() or "District Court",
                    "jurisdiction": juris.strip() or "Original",
                    "petitioner": pet.strip(),
                    "respondent": resp.strip(),
                    "advocates": adv.strip(),
                    "case_type": ctype,
                    "status": status,
                    "next_hearing": hearing.isoformat(),
                    "hearing_time": "10:30 AM",
                    "bench": "Single Judge / Division Bench",
                    "description": desc.strip(),
                    "documents": [],
                    "chronology": [],
                    "analysis": {},
                    "arguments": [],
                    "hearings": [{"id": f"hr-{str(uuid.uuid4())[:5]}", "date": hearing.isoformat(), "time": "10:30 AM", "court": court.strip(), "purpose": "First Hearing", "reminder_status": "Pending"}],
                    "conversations": [],
                }
                ws["cases"].insert(0, new_case)
                ws["active_case_id"] = new_case["id"]
                save_workspace(ws)
                st.session_state.nav_page = "My Cases"
                st.session_state.open_case_ws = True
                st.rerun()


def render_legal_research_page(ws, client, index, metadata, gen_fn):
    st.subheader("Legal Research")
    st.caption("Search Indian statutes, Supreme Court & High Court judgments, and precedent citations with filters.")

    q = st.text_input("Research Query", placeholder="e.g. Section 420 IPC cheating, Article 21 privacy, bail under BNSS 480")
    f1, f2, f3, f4 = st.columns(4)
    court_f = f1.selectbox("Court", ["All Courts", "Supreme Court of India", "High Courts", "District / Tribunals"])
    year_f = f2.selectbox("Year", ["All Years", "2025", "2024", "2023", "2022", "2021", "2020"])
    ctype_f = f3.selectbox("Case Type", ["All Types", "Criminal", "Civil", "Constitutional", "Commercial", "Cyber"])
    prov_f = f4.text_input("Legal Provision", placeholder="e.g. BNS 318 / Art. 21")

    if st.button("Search Legal Sources", type="primary") and q.strip() and client and index:
        full_q = f"{q} {'' if court_f == 'All Courts' else court_f} {'' if year_f == 'All Years' else year_f} {'' if ctype_f == 'All Types' else ctype_f} {prov_f}".strip()
        with st.spinner("Running Legal Research Agent across FAISS, Indian Kanoon, and Legal Web..."):
            res = run_agentic_pipeline(
                client, index, metadata, full_q, agent_name="Legal Research Agent",
                user_role=ws["user_profile"]["role"], active_case=get_active_case(ws),
                ik_token=st.session_state.ik_token, enable_web_search=st.session_state.enable_web_search,
                model_name=st.session_state.selected_model, generate_fn=gen_fn,
            )
        st.session_state["_last_research_res"] = res

    res = st.session_state.get("_last_research_res")
    if res:
        with st.container(border=True):
            st.markdown(f"**Research Synthesis** · Confidence {res['confidence_score']}% ({res['confidence_tier']}) · {res['elapsed_sec']}s")
            st.markdown(res["answer"])
            c_save, c_dl = st.columns([1, 1])
            if c_save.button("Save to Research Collection", use_container_width=True):
                ws.setdefault("research_collection", []).insert(0, {
                    "id": f"rc-{str(uuid.uuid4())[:6]}",
                    "saved_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
                    "summary": res["answer"][:1500],
                })
                save_workspace(ws)
                st.success("Saved to Research Collection.")
            c_dl.download_button("Export Research Brief (PDF)", data=export_pdf_bytes("Legal Research Brief", res["answer"]), file_name="research_brief.pdf", mime="application/pdf", use_container_width=True)

        t1, t2, t3 = st.tabs(["Statutes (FAISS)", "Indian Kanoon Precedents", "Live Web Sources"])
        with t1:
            for d in res["retrieved_docs"]:
                st.markdown(f"**{d['source']}** (Pages {d['pages']}, Relevance `{d['score']:.3f}`)")
                st.caption(d["text"])
        with t2:
            if not res["precedents"]:
                st.info("No Indian Kanoon results (add token in Settings to enable direct API lookup).")
            for p in res["precedents"]:
                st.markdown(f"**[{p['title']}]({p['url']})** · {p['docsource']} ({p['publishdate']})")
                st.caption(p.get("headline", ""))
        with t3:
            for w in res["web_results"]:
                st.markdown(f"**[{w['title']}]({w['url']})**")
                st.caption(w.get("snippet", ""))


def render_case_law_search_page(ws, cached_sc_fn):
    st.subheader("Case Law Search — Supreme Court Open Data")
    st.caption("Browse and search Indian Supreme Court judgments from AWS Open Data S3 and eSCR.")
    c1, c2 = st.columns([3, 1])
    q = c1.text_input("Search by party, subject, or citation", placeholder="e.g. Haryana, privacy, bail, contract")
    yr = c2.selectbox("Judgment Year", [2025, 2024, 2023, 2022, 2021, 2020])
    with st.spinner("Fetching Supreme Court judgment metadata..."):
        sc_res, err = cached_sc_fn(yr, q)
    if err:
        st.warning(f"AWS S3 fetch error: {err}")
    elif not sc_res:
        st.info("No matching judgments found in the sampled partition.")
    else:
        for idx, item in enumerate(sc_res):
            with st.container(border=True):
                nc = item.get("neutral_citation") or f"SC {item.get('year', '')}"
                st.caption(f"{nc} · Path: {item.get('path', '')}")
                st.markdown(f"**{item['title']}**")
                b1, b2 = st.columns([1.2, 1.2])
                b1.link_button("Open in eSCR", item["escr_url"], use_container_width=True)
                if b2.button("Save to Research Collection", key=f"sc_save_{idx}", use_container_width=True):
                    ws.setdefault("research_collection", []).insert(0, {"id": f"sc-{idx}", "saved_at": datetime.now().strftime("%Y-%m-%d"), "summary": f"{nc}: {item['title']}"})
                    save_workspace(ws)
                    st.toast("Saved to collection")


def render_bare_acts_page(ws, client, index, metadata, gen_fn):
    st.subheader("Bare Acts & Statutory Crosswalk (IPC / CrPC / IEA -> BNS / BNSS / BSA)")
    q = st.text_input("Lookup Section or Offence", placeholder="e.g. Section 420 IPC, Section 154 CrPC, Section 65B IEA, or 'cheating'")
    if q:
        cw = detect_statute_crosswalks(q)
        if cw:
            for item in cw:
                st.success(f"{item['legacy']}  -->  {item['modern']} ({item['description']})")
        if client and index and st.button("Explain Provision with Statutory Crosswalk Agent", type="primary"):
            with st.spinner("Retrieving Bare Act text..."):
                res = run_agentic_pipeline(
                    client, index, metadata, q, agent_name="Statutory Crosswalk Agent",
                    user_role=ws["user_profile"]["role"], ik_token=st.session_state.ik_token,
                    enable_web_search=False, model_name=st.session_state.selected_model, generate_fn=gen_fn,
                )
            st.markdown(res["answer"])

    st.markdown("#### Quick Crosswalk Reference")
    rows = [{"Legacy Provision": f"{k[0].upper()} Sec. {k[1].upper()}", "New Provision (2023)": v[0], "Subject": v[1]} for k, v in STATUTE_CROSSWALK.items()]
    st.dataframe(rows, use_container_width=True, hide_index=True)


def render_precedent_or_authority_page(ws, client, index, metadata, gen_fn, mode_name):
    st.subheader(mode_name)
    placeholder = "Enter citation or legal proposition to verify (e.g. 'Maneka Gandhi vs Union of India Art. 21' or 'Section 438 CrPC anticipatory bail')" if mode_name == "Authority Check" else "Describe the legal issue or facts to find supporting Indian precedents..."
    q = st.text_area("Query", placeholder=placeholder, height=100)
    agent = "Authority Verification Agent" if mode_name == "Authority Check" else "Legal Research Agent"
    if st.button(f"Run {agent}", type="primary") and q.strip() and client and index:
        with st.spinner(f"Running {agent}..."):
            res = run_agentic_pipeline(
                client, index, metadata, q, agent_name=agent,
                user_role=ws["user_profile"]["role"], active_case=get_active_case(ws),
                ik_token=st.session_state.ik_token, enable_web_search=st.session_state.enable_web_search,
                model_name=st.session_state.selected_model, generate_fn=gen_fn,
            )
        with st.container(border=True):
            st.caption(f"Confidence: {res['confidence_score']}% ({res['confidence_tier']}) · {res['elapsed_sec']}s")
            st.markdown(res["answer"])


def render_document_analyzer_page(ws, client, index, metadata, gen_fn, doc_fn):
    st.subheader("Document Analyzer")
    st.caption("3-pane document workspace: upload PDF/DOCX/Images, preview extracted text, and run structured AI analysis.")

    up_files = st.file_uploader("Upload Documents (PDF, DOCX, TXT, PNG, JPG)", type=["pdf", "docx", "txt", "png", "jpg", "jpeg"], accept_multiple_files=True)
    if up_files and st.button("Add to Document Library", type="primary"):
        for f in up_files:
            raw = f.getvalue()
            txt, pg = extract_text_from_upload(f.name, raw, f.type or "")
            if not txt and client:
                txt = doc_fn(client, f, st.session_state.selected_model) or ""
            ws.setdefault("documents_library", []).insert(0, {
                "id": f"lib-{str(uuid.uuid4())[:6]}",
                "name": f.name,
                "pages": pg or 1,
                "uploaded_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
                "text": txt,
            })
        save_workspace(ws)
        st.rerun()

    lib = ws.get("documents_library", [])
    left, center, right = st.columns([1.0, 1.35, 1.35], gap="medium")

    with left:
        st.markdown("**Uploaded Documents**")
        if not lib:
            st.caption("No documents uploaded yet.")
            selected_doc = None
        else:
            doc_names = {d["id"]: f"{d['name']} ({d['pages']}p)" for d in lib}
            sel_id = st.radio("Select Document", options=list(doc_names.keys()), format_func=lambda x: doc_names[x], label_visibility="collapsed")
            selected_doc = next((d for d in lib if d["id"] == sel_id), lib[0])

    with center:
        st.markdown("**Document Preview**")
        if selected_doc:
            st.text_area("Extracted Content", value=selected_doc.get("text", "")[:8000], height=420, label_visibility="collapsed")
        else:
            st.info("Upload and select a document to preview its contents.")

    with right:
        st.markdown("**AI Analysis Panel**")
        if selected_doc and client:
            task = st.selectbox("Analysis Task", ["Executive Summary & Parties", "Extract Dates & Citations", "Highlight Legal Issues & Risks", "Ask Custom Question"])
            custom_q = st.text_input("Question (if custom)", placeholder="Ask a specific question about this document...")
            if st.button("Run Analysis", type="primary", use_container_width=True):
                q_str = custom_q if (task == "Ask Custom Question" and custom_q) else f"Perform {task} on this document with source page references where available."
                with st.spinner("Analyzing document..."):
                    res = run_agentic_pipeline(
                        client, index, metadata, q_str, agent_name="Case Analyzer",
                        user_role=ws["user_profile"]["role"], ik_token=st.session_state.ik_token,
                        enable_web_search=False, model_name=st.session_state.selected_model,
                        generate_fn=gen_fn, extracted_doc_summary=selected_doc.get("text", "")[:7000],
                    )
                st.session_state["_doc_analysis_out"] = res["answer"]

            out = st.session_state.get("_doc_analysis_out")
            if out:
                st.markdown(out)
                st.download_button("Export Analysis (PDF)", data=export_pdf_bytes(f"Analysis - {selected_doc['name']}", out), file_name="document_analysis.pdf", mime="application/pdf", use_container_width=True)


def render_drafter_page(ws, client, gen_fn):
    st.subheader("Draft Legal Documents")
    st.caption("Draft, edit, version, and export Indian legal documents. Always verify with a qualified advocate before filing.")

    doc_types = ["Legal Notice", "Petition", "Affidavit", "Written Statement", "Application", "Memorandum", "Contract", "Research Brief"]
    c1, c2, c3 = st.columns(3)
    dtype = c1.selectbox("Document Type", doc_types)
    case_opts = {"None": "Standalone Draft"} | {c["id"]: c["title"] for c in ws["cases"]}
    sel_case_id = c2.selectbox("Associated Case", options=list(case_opts.keys()), format_func=lambda x: case_opts[x])
    lang = c3.selectbox("Language", ["English", "Hindi", "Telugu", "Tamil", "Marathi"])

    facts = st.text_area("Facts, Parties & Relief Sought", height=110, placeholder="Provide party details, chronology, statutory basis, and specific relief...")
    if st.button("Generate Draft", type="primary") and facts.strip() and client:
        case_ctx = next((c for c in ws["cases"] if c["id"] == sel_case_id), None)
        ctx_str = f"Case: {case_ctx['title']} ({case_ctx['court']})\n" if case_ctx else ""
        prompt = (
            f"Draft a formal Indian {dtype} in {lang}. Do NOT use emojis. "
            f"Use proper Indian court/legal formatting with clear placeholders ([Name], [Address], [Date]).\n"
            f"{ctx_str}Facts & Instructions:\n{facts}\n\n"
            f"End with a clear verification notice stating this draft requires advocate review before filing."
        )
        with st.spinner(f"Generating {dtype}..."):
            resp, _ = gen_fn(client, st.session_state.selected_model, prompt)
        st.session_state["_active_draft_text"] = resp.text
        st.session_state["_active_draft_title"] = f"{dtype} — {datetime.now().strftime('%d %b %H:%M')}"

    draft_text = st.session_state.get("_active_draft_text", "")
    if draft_text:
        edited = st.text_area("Editable Draft", value=draft_text, height=340, key="draft_editor_area")
        st.session_state["_active_draft_text"] = edited

        b1, b2, b3, b4 = st.columns(4)
        if b1.button("Save Draft Version", type="primary", use_container_width=True):
            ws.setdefault("drafts", []).insert(0, {
                "id": f"dr-{str(uuid.uuid4())[:6]}",
                "title": st.session_state.get("_active_draft_title", dtype),
                "type": dtype,
                "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
                "content": edited,
            })
            save_workspace(ws)
            st.success("Draft version saved.")
        if b2.button("AI Refine / Polish", use_container_width=True) and client:
            with st.spinner("Polishing legal language..."):
                resp, _ = gen_fn(client, st.session_state.selected_model, f"Polish and strengthen the legal drafting precision of this Indian {dtype}, keeping all placeholders:\n\n{edited}")
            st.session_state["_active_draft_text"] = resp.text
            st.rerun()
        b3.download_button("Export DOCX", data=export_docx_bytes(dtype, edited), file_name=f"{dtype.lower().replace(' ', '_')}.docx", mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document", use_container_width=True)
        b4.download_button("Export PDF", data=export_pdf_bytes(dtype, edited), file_name=f"{dtype.lower().replace(' ', '_')}.pdf", mime="application/pdf", use_container_width=True)

    if ws.get("drafts"):
        with st.expander(f"Saved Draft Versions ({len(ws['drafts'])})"):
            for d in ws["drafts"]:
                st.markdown(f"**{d['title']}** ({d['updated_at']})")
                if st.button("Load into Editor", key=f"ld_dr_{d['id']}"):
                    st.session_state["_active_draft_text"] = d["content"]
                    st.session_state["_active_draft_title"] = d["title"]
                    st.rerun()


def render_learning_page(ws, client, index, metadata, gen_fn, title):
    st.subheader(title)
    st.caption("Clear explanations of Indian legal doctrines, landmark judgments, ratio decidendi, and statutory concepts.")
    q = st.text_input("Topic, Case Name, or Legal Concept", placeholder="e.g. Basic Structure Doctrine (Kesavananda Bharati), Proportionality in Article 21, Anticipatory Bail")
    if st.button("Explain", type="primary") and q.strip() and client and index:
        with st.spinner("Preparing structured explanation..."):
            res = run_agentic_pipeline(
                client, index, metadata, f"Explain clearly with ratio decidendi, key principles, and Indian statutory context: {q}",
                agent_name="Legal Research Agent", user_role="Law Student",
                ik_token=st.session_state.ik_token, enable_web_search=st.session_state.enable_web_search,
                model_name=st.session_state.selected_model, generate_fn=gen_fn,
            )
        st.markdown(res["answer"])


def render_calendar_and_deadlines(ws, view_mode):
    st.subheader(view_mode)
    if view_mode == "Hearing Calendar":
        hearings_found = False
        for c in ws["cases"]:
            for h in c.get("hearings", []):
                hearings_found = True
                with st.container(border=True):
                    st.markdown(f"**{h['date']} {h.get('time', '')}** — {c['title']}")
                    st.caption(f"{h.get('court', c['court'])} · {h.get('purpose', '')} · Reminder: {h.get('reminder_status', 'Pending')}")
        if not hearings_found:
            st.info("No hearings scheduled yet. Add a case and hearing date to track them here.")
    elif view_mode == "Deadlines & Reminders":
        with st.form("add_deadline_form"):
            c1, c2, c3 = st.columns([2.5, 1, 1])
            d_title = c1.text_input("Task / Deadline", placeholder="e.g. File Rejoinder Affidavit")
            d_date = c2.date_input("Due Date", value=date.today())
            d_prio = c3.selectbox("Priority", ["High", "Medium", "Low"])
            if st.form_submit_button("Add Deadline", type="primary") and d_title.strip():
                ws.setdefault("deadlines", []).insert(0, {
                    "id": f"dl-{str(uuid.uuid4())[:5]}",
                    "title": d_title.strip(),
                    "due_date": d_date.isoformat(),
                    "priority": d_prio,
                    "status": "Pending",
                })
                save_workspace(ws)
                st.rerun()
        for d in ws.get("deadlines", []):
            c1, c2 = st.columns([4, 1])
            c1.markdown(f"**{d['title']}** · Due `{d['due_date']}` · Priority `{d['priority']}` · Status `{d['status']}`")
            if d["status"] == "Pending" and c2.button("Mark Done", key=f"done_{d['id']}"):
                d["status"] = "Completed"
                save_workspace(ws)
                st.rerun()
    elif view_mode == "Case Timeline":
        c = get_active_case(ws)
        if c:
            st.markdown(f"#### Timeline: {c['title']}")
            if c.get("chronology"):
                st.table(c["chronology"])
            else:
                st.info("No chronology events yet. Open Case Workspace -> Chronology to auto-extract or add events.")


def render_court_updates_page():
    st.subheader("Court Updates, Trends & Official Judiciary Portals")
    t1, t2 = st.tabs(["Indian Case-Type Trends", "Official Court Portals"])
    with t1:
        for tr in CASE_TRENDS:
            with st.container(border=True):
                st.markdown(f"**{tr['category']}**")
                st.caption(f"Forum: {tr['typical_forum']} · Statutes: {tr['statutes']}")
                st.write(tr["timeline_note"])
                st.link_button("Open Official Portal", tr["portal"])
    with t2:
        for p in OFFICIAL_PORTALS:
            with st.container(border=True):
                st.caption(p["scope"])
                st.markdown(f"**{p['name']}**")
                st.write(p["description"])
                st.link_button("Visit Portal", p["url"])


def render_settings_page(ws, available_models, model_labels, client=None):
    st.subheader("Settings, AI Brain & Profile")

    st.markdown("#### Configure AI Brain (Bring Your Own Key)")
    provider_list = list(PROVIDERS.keys())
    cur_provider = st.session_state.get("selected_provider", provider_list[0])
    if cur_provider not in provider_list:
        cur_provider = provider_list[0]

    chosen_provider = st.selectbox("AI Brain Provider", provider_list, index=provider_list.index(cur_provider), key="settings_provider_select")
    p_info = PROVIDERS[chosen_provider]
    p_models = p_info["models"]
    cur_model = st.session_state.get("selected_model", p_models[0])
    if cur_model not in p_models:
        cur_model = p_models[0]

    with st.form("full_settings_form"):
        c1, c2 = st.columns(2)
        name = c1.text_input("Full Name", value=ws["user_profile"]["name"])
        role = c2.selectbox("User Role", ["General Public", "Lawyer", "Law Student"], index=["General Public", "Lawyer", "Law Student"].index(ws["user_profile"].get("role", "Lawyer")))
        model = st.selectbox("Brain Model", p_models, index=p_models.index(cur_model), format_func=lambda m: p_info["labels"].get(m, m))
        brain_key = st.text_input(
            f"{chosen_provider} API Key",
            value=st.session_state.get("brain_api_keys", {}).get(chosen_provider, ""),
            type="password",
            placeholder=p_info["key_placeholder"],
        )
        web_on = st.toggle("Enable Live Indian Legal Web Search", value=st.session_state.enable_web_search)
        ik_tok = st.text_input("Indian Kanoon API Token (optional)", value=st.session_state.ik_token, type="password")

        b_save, b_test = st.columns([1, 1])
        save_clicked = b_save.form_submit_button("Save Settings", type="primary", use_container_width=True)
        test_clicked = b_test.form_submit_button("Save & Test AI Brain", use_container_width=True)

        if save_clicked or test_clicked:
            ws["user_profile"]["name"] = name.strip() or "User"
            ws["user_profile"]["role"] = role
            ws["user_profile"]["onboarded"] = True
            st.session_state.selected_provider = chosen_provider
            st.session_state.selected_model = model
            st.session_state.setdefault("brain_api_keys", {})[chosen_provider] = brain_key.strip()
            st.session_state.enable_web_search = web_on
            st.session_state.ik_token = ik_tok.strip()
            ws["user_profile"]["provider"] = chosen_provider
            ws["user_profile"]["model"] = model
            save_workspace(ws, st.session_state.get("workspace_path"))
            st.success("Settings saved.")

        if test_clicked:
            try:
                with st.spinner(f"Testing {chosen_provider} ({model})..."):
                    resp, used_m = generate_brain_response(
                        client, chosen_provider, model, "Reply with OK only.", custom_key=brain_key.strip()
                    )
                st.success(f"Connected to {chosen_provider} ({used_m}): {resp.text.strip()[:40]}")
            except Exception as e:
                st.error(f"Connection failed: {e}")
