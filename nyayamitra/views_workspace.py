import html
import uuid
from datetime import datetime, date
import streamlit as st

from storage import (
    save_workspace,
    extract_text_from_upload,
    export_pdf_bytes,
    export_docx_bytes,
    export_csv_bytes,
)
from assets import lucide_icon, status_badge, supreme_court_watermark_svg
from agents import (
    AGENT_DEFINITIONS,
    run_agentic_pipeline,
    prepare_agentic_context,
    enhance_legal_prompt,
    generate_structured_case_analysis,
    extract_structured_chronology,
)
from legal_sources import (
    OFFICIAL_PORTALS,
    search_indian_kanoon,
    search_indian_legal_web,
)


SUGGESTED_PROMPTS = [
    "Find relevant Supreme Court judgments.",
    "Explain Section 420 IPC and its corresponding BNS provision.",
    "Analyze the strengths and weaknesses of my case.",
    "Find precedents supporting my argument.",
    "Generate a legal notice.",
    "Summarize this judgment.",
]


def get_active_case(ws):
    for c in ws["cases"]:
        if c["id"] == ws.get("active_case_id"):
            return c
    return ws["cases"][0] if ws["cases"] else None


def get_active_conv(ws):
    for conv in ws["conversations"]:
        if conv["id"] == ws.get("active_conv_id"):
            return conv
    return ws["conversations"][0]


def render_onboarding_banner(ws):
    profile = ws["user_profile"]
    if profile.get("onboarded"):
        return
    with st.container(border=True):
        st.markdown("**Personalize Your NyayaMitra Workspace**")
        st.caption("Select your primary role to tailor AI explanations, research depth, and drafting tone. All features remain accessible.")
        c1, c2, c3, c4 = st.columns([1.2, 1.2, 1.2, 0.9])
        for col, role_name in zip([c1, c2, c3], ["General Public", "Lawyer", "Law Student"]):
            if col.button(role_name, key=f"onboard_{role_name}", use_container_width=True, type="primary" if profile["role"] == role_name else "secondary"):
                profile["role"] = role_name
                profile["onboarded"] = True
                save_workspace(ws)
                st.rerun()
        if c4.button("Dismiss", key="onboard_dismiss", use_container_width=True):
            profile["onboarded"] = True
            save_workspace(ws)
            st.rerun()


def render_home(ws, client, index, metadata, gen_fn, doc_fn, cached_sc_fn, stream_fn=None):
    render_onboarding_banner(ws)

    # Dashboard Header with subtle Supreme Court architectural watermark
    sc_svg = supreme_court_watermark_svg()
    st.markdown(f"""
    <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem; margin-bottom:0.8rem;">
        <div>
            <div style="font-size:1.65rem; font-weight:700; color:var(--nm-text); letter-spacing:-0.02em;">
                Your <span style="color:var(--nm-accent);">Legal Intelligence</span> Workspace
            </div>
            <div style="font-size:0.9rem; color:var(--nm-muted); margin-top:0.2rem;">
                Research cases, analyze documents, prepare arguments and manage your legal work with AI.
            </div>
        </div>
        <div style="flex-shrink:0;">{sc_svg}</div>
    </div>
    """, unsafe_allow_html=True)

    # Main 2-Column Split: Left/Center AI + Quick Actions | Right Intelligence Panel
    main_col, right_col = st.columns([2.05, 1.0], gap="large")

    with main_col:
        # ---- Central AI Workspace ----
        with st.container(border=True):
            h_left, h_right = st.columns([2.2, 1.4])
            with h_left:
                bot_ico = lucide_icon("bot", "#8B7CF6", 19)
                st.markdown(f"""
                <div style="display:flex; align-items:center; gap:0.45rem;">
                    {bot_ico}
                    <span style="font-size:1.1rem; font-weight:700; color:var(--nm-text);">Ask NyayaMitra</span>
                </div>
                <div style="font-size:0.82rem; color:var(--nm-muted); margin:0.15rem 0 0.5rem 0;">Your intelligent legal research and case preparation assistant.</div>
                """, unsafe_allow_html=True)
            with h_right:
                conv_titles = {c["id"]: c["title"] for c in ws["conversations"]}
                selected_conv_id = st.selectbox(
                    "Conversation",
                    options=list(conv_titles.keys()),
                    index=list(conv_titles.keys()).index(ws["active_conv_id"]) if ws["active_conv_id"] in conv_titles else 0,
                    format_func=lambda cid: conv_titles[cid],
                    label_visibility="collapsed",
                )
                if selected_conv_id != ws["active_conv_id"]:
                    ws["active_conv_id"] = selected_conv_id
                    save_workspace(ws)
                    st.rerun()

            a_col, new_col = st.columns([3.2, 1.0])
            with a_col:
                selected_agent = st.selectbox(
                    "Active AI Agent",
                    options=list(AGENT_DEFINITIONS.keys()),
                    index=list(AGENT_DEFINITIONS.keys()).index(st.session_state.selected_agent),
                    label_visibility="collapsed",
                )
                st.session_state.selected_agent = selected_agent
            with new_col:
                if st.button("+ New Chat", key="home_new_chat", use_container_width=True):
                    new_c = {
                        "id": f"conv-{str(uuid.uuid4())[:6]}",
                        "title": f"Session {len(ws['conversations']) + 1}",
                        "updated_at": datetime.now().isoformat(),
                        "messages": [],
                    }
                    ws["conversations"].insert(0, new_c)
                    ws["active_conv_id"] = new_c["id"]
                    save_workspace(ws)
                    st.rerun()

            st.caption(AGENT_DEFINITIONS[selected_agent]["desc"])

            active_conv = get_active_conv(ws)
            msgs = active_conv["messages"]

            # Suggested Prompts when empty
            if not msgs:
                st.markdown('<div style="font-size:0.75rem; font-weight:600; color:var(--nm-muted); text-transform:uppercase; letter-spacing:0.05em; margin:0.4rem 0;">Suggested Prompts</div>', unsafe_allow_html=True)
                p_rows = [SUGGESTED_PROMPTS[:3], SUGGESTED_PROMPTS[3:]]
                for r_idx, row in enumerate(p_rows):
                    cols = st.columns(3, gap="small")
                    for c_idx, p_text in enumerate(row):
                        if cols[c_idx].button(p_text, key=f"sug_{r_idx}_{c_idx}", use_container_width=True):
                            st.session_state.pending_prompt = p_text
            else:
                chat_area = st.container()
                with chat_area:
                    for idx, m in enumerate(msgs):
                        if m["role"] == "user":
                            att = f" [Attached: {html.escape(m['attachment'])}]" if m.get("attachment") else ""
                            st.markdown(f'<div class="user-msg">{html.escape(m["content"])}{att}</div>', unsafe_allow_html=True)
                        else:
                            meta = [m.get("agent", "NyayaMitra")]
                            if m.get("confidence_tier"):
                                meta.append(f"{m['confidence_tier']} Confidence")
                            st.markdown(f'<div class="ai-msg-meta">{" &middot; ".join(meta)}</div>', unsafe_allow_html=True)
                            if m.get("crosswalks"):
                                cw = " | ".join([f"{c['legacy']} -> {c['modern']}" for c in m["crosswalks"]])
                                st.caption(f"Statutory Crosswalk: {cw}")
                            st.markdown(m["content"])
                            if m.get("retrieved_docs") or m.get("precedents") or m.get("web_results"):
                                with st.expander("Sources & Citations", expanded=False):
                                    for d in m.get("retrieved_docs", []):
                                        st.caption(f"{d['source']} (Pages {d['pages']}, Sim {d['score']:.2f})")
                                    for p in m.get("precedents", []):
                                        st.markdown(f"- [{p['title']}]({p['url']})")
                                    for w in m.get("web_results", []):
                                        st.markdown(f"- [{w['title']}]({w['url']})")

                # Action bar for latest AI message
                if msgs and msgs[-1]["role"] == "assistant":
                    last_ans = msgs[-1]["content"]
                    ac1, ac2, ac3, ac4, ac5 = st.columns([1.1, 1.1, 1.1, 0.8, 0.8], gap="small")
                    ac1.download_button("Export PDF", data=export_pdf_bytes("NyayaMitra Legal Brief", last_ans), file_name="nyayamitra_brief.pdf", mime="application/pdf", use_container_width=True)
                    ac2.download_button("Export DOCX", data=export_docx_bytes("NyayaMitra Legal Brief", last_ans), file_name="nyayamitra_brief.docx", mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document", use_container_width=True)
                    if ac3.button("Regenerate", key="regen_last", use_container_width=True):
                        last_user = next((x["content"] for x in reversed(msgs) if x["role"] == "user"), None)
                        if last_user:
                            msgs.pop()
                            st.session_state.pending_prompt = last_user
                            st.session_state._skip_user_append = True
                            st.rerun()
                    if ac4.button("Helpful", key="fb_up", use_container_width=True):
                        st.toast("Feedback recorded: Helpful")
                    if ac5.button("Needs Work", key="fb_down", use_container_width=True):
                        st.toast("Feedback recorded")

            # Multi-line Input Form (wraps text cleanly so full query is always visible)
            with st.form("ask_nyayamitra_form", clear_on_submit=True):
                user_q = st.text_area(
                    "Prompt",
                    placeholder="Ask about a judgment, legal provision, case strategy or document...",
                    label_visibility="collapsed",
                    height=105,
                )
                up_col, enh_col, send_col = st.columns([3.4, 1.0, 1.0], gap="small")
                with up_col:
                    up_file = st.file_uploader(
                        "Attach PDF, DOCX, or Image",
                        type=["pdf", "docx", "png", "jpg", "jpeg", "txt"],
                        label_visibility="collapsed",
                    )
                with enh_col:
                    enh_btn = st.form_submit_button("Enhance", use_container_width=True)
                with send_col:
                    send_btn = st.form_submit_button("Send", type="primary", use_container_width=True)

            prompt_to_run = None
            if enh_btn and user_q.strip() and client:
                with st.spinner("Refining query..."):
                    prompt_to_run = enhance_legal_prompt(client, user_q.strip(), st.session_state.selected_model, gen_fn)
            elif send_btn and (user_q.strip() or up_file is not None):
                prompt_to_run = user_q.strip() or f"Analyze attached file: {up_file.name}"
            elif st.session_state.pending_prompt:
                prompt_to_run = st.session_state.pending_prompt
                st.session_state.pending_prompt = None

            if prompt_to_run:
                if not client or not index:
                    st.error("Verify GEMINI_API_KEY and FAISS vector store.")
                else:
                    extracted_doc = active_conv.get("doc_context")
                    if up_file is not None:
                        raw = up_file.getvalue()
                        txt, _ = extract_text_from_upload(up_file.name, raw, up_file.type or "")
                        extracted_doc = txt[:6000] if txt else doc_fn(client, up_file, st.session_state.selected_model)
                        if extracted_doc:
                            active_conv["doc_context"] = extracted_doc

                    if not st.session_state.pop("_skip_user_append", False):
                        if not msgs:
                            active_conv["title"] = prompt_to_run[:36] + ("..." if len(prompt_to_run) > 36 else "")
                        msgs.append({
                            "role": "user",
                            "content": prompt_to_run,
                            "attachment": up_file.name if up_file else None,
                        })

                    # Antigravity-style live status buffer + dynamic typing stream
                    with st.status("Initializing legal agent...", expanded=True) as live_status:
                        def _on_step(step_msg):
                            live_status.update(label=step_msg)
                            live_status.write(step_msg)

                        if up_file is not None:
                            _on_step("Extracting attached document...")

                        ctx = prepare_agentic_context(
                            client=client,
                            index=index,
                            metadata=metadata,
                            user_query=prompt_to_run,
                            agent_name=selected_agent,
                            user_role=ws["user_profile"]["role"],
                            active_case=get_active_case(ws),
                            chat_history=msgs[:-1],
                            ik_token=st.session_state.ik_token,
                            enable_web_search=st.session_state.enable_web_search,
                            extracted_doc_summary=extracted_doc,
                            status_cb=_on_step,
                        )
                        _on_step("Synthesizing legal response...")
                        live_status.update(label=f"{selected_agent} · Drafting response...", state="running", expanded=False)

                    st.markdown(f'<div class="ai-msg-meta">{html.escape(selected_agent)} &middot; {ctx["confidence_tier"]} Confidence</div>', unsafe_allow_html=True)
                    if ctx["crosswalks"]:
                        cw = " | ".join([f"{c['legacy']} -> {c['modern']}" for c in ctx["crosswalks"]])
                        st.caption(f"Statutory Crosswalk: {cw}")

                    if stream_fn is not None:
                        streamed_answer = st.write_stream(
                            stream_fn(client, st.session_state.selected_model, ctx["prompt"], config=ctx["config"])
                        )
                        final_text = streamed_answer if isinstance(streamed_answer, str) else "".join(streamed_answer)
                    else:
                        resp, _ = gen_fn(client, st.session_state.selected_model, ctx["prompt"], config=ctx["config"])
                        final_text = resp.text
                        st.markdown(final_text)

                    live_status.update(label=f"Completed · {ctx['confidence_tier']} Confidence", state="complete", expanded=False)

                    msgs.append({
                        "role": "assistant",
                        "content": final_text,
                        "agent": ctx["agent"],
                        "crosswalks": ctx["crosswalks"],
                        "retrieved_docs": ctx["retrieved_docs"],
                        "precedents": ctx["precedents"],
                        "web_results": ctx["web_results"],
                        "confidence_score": ctx["confidence_score"],
                        "confidence_tier": ctx["confidence_tier"],
                    })
                    active_conv["updated_at"] = datetime.now().isoformat()
                    save_workspace(ws, st.session_state.get("workspace_path"))
                    st.rerun()

        # ---- 8 Quick Actions Grid ----
        st.markdown('<div style="font-size:0.85rem; font-weight:700; color:var(--nm-text); margin:0.9rem 0 0.45rem 0;">Quick Actions</div>', unsafe_allow_html=True)
        qa_actions = [
            ("Legal Research", "search-check", "#635BDB", "Legal Research", None),
            ("Analyze Documents", "file-search", "#16A37A", "Document Analyzer", None),
            ("Draft Legal Documents", "file-pen-line", "#635BDB", "Draft Legal Documents", None),
            ("Find Precedents", "scale", "#8B7CF6", "Precedent Finder", None),
            ("Analyze Case", "folder-kanban", "#E9A23B", "My Cases", "Case Analysis"),
            ("Check Case Status", "landmark", "#16A37A", "Court Updates", None),
            ("Generate Case Chronology", "git-branch", "#635BDB", "My Cases", "Chronology"),
            ("Authority Verification", "shield-check", "#8B7CF6", "Authority Check", None),
        ]
        for row_actions in [qa_actions[:4], qa_actions[4:]]:
            cols = st.columns(4, gap="small")
            for c, (label, ico_name, ico_col, target_page, target_tab) in zip(cols, row_actions):
                with c:
                    st.markdown(f'<div style="margin-bottom:0.2rem;">{lucide_icon(ico_name, ico_col, 15)}</div>', unsafe_allow_html=True)
                    if st.button(label, key=f"qa_{label}", use_container_width=True):
                        st.session_state.nav_page = target_page
                        if target_tab:
                            st.session_state.case_ws_tab = target_tab
                            st.session_state.open_case_ws = True
                        st.rerun()

    # ---- RIGHT INTELLIGENCE PANEL ----
    with right_col:
        active_case = get_active_case(ws)
        with st.container(border=True):
            st.markdown('<div class="panel-heading">CURRENT CASE</div>', unsafe_allow_html=True)
            if active_case:
                st.markdown(f"""
                <div style="font-size:0.92rem; font-weight:700; color:var(--nm-text);">{html.escape(active_case['title'])}</div>
                <div style="font-size:0.76rem; color:var(--nm-muted); margin-bottom:0.45rem;">{html.escape(active_case.get('case_number', ''))} &middot; {html.escape(active_case.get('case_type', ''))}</div>
                <div style="margin-bottom:0.45rem;">{status_badge(active_case.get('status', 'Active'))}</div>
                <div class="kv-row"><span class="kv-k">Court</span><span class="kv-v">{html.escape(active_case.get('court', ''))}</span></div>
                <div class="kv-row"><span class="kv-k">Next Hearing</span><span class="kv-v">{html.escape(active_case.get('next_hearing', 'TBD'))}</span></div>
                """, unsafe_allow_html=True)
                if st.button("Open Case Workspace", key="right_open_ws", use_container_width=True, type="primary"):
                    st.session_state.nav_page = "My Cases"
                    st.session_state.open_case_ws = True
                    st.rerun()
            else:
                st.caption("No active case selected.")
                if st.button("+ Create First Case", key="right_new_case", use_container_width=True):
                    st.session_state.nav_page = "New Case"
                    st.rerun()

        with st.container(border=True):
            st.markdown('<div class="panel-heading">UPCOMING HEARINGS</div>', unsafe_allow_html=True)
            all_hearings = []
            for c in ws["cases"]:
                for h in c.get("hearings", []):
                    all_hearings.append((h.get("date", "9999-99-99"), c["title"], h.get("court", c["court"]), h.get("reminder_status", "Pending")))
            all_hearings.sort(key=lambda x: x[0])
            if not all_hearings:
                st.caption("No upcoming hearings scheduled.")
            for h_date, c_title, h_court, r_stat in all_hearings[:3]:
                st.markdown(f"""
                <div style="padding:0.4rem 0; border-bottom:1px solid var(--nm-divider);">
                    <div style="font-size:0.8rem; font-weight:600; color:var(--nm-text);">{html.escape(c_title[:30])}</div>
                    <div style="font-size:0.73rem; color:var(--nm-muted);">{html.escape(h_date)} &middot; {html.escape(h_court[:22])} &middot; {html.escape(r_stat)}</div>
                </div>
                """, unsafe_allow_html=True)

        with st.container(border=True):
            st.markdown('<div class="panel-heading">LEGAL UPDATES</div>', unsafe_allow_html=True)
            sc_items, _ = cached_sc_fn(2025, "")
            if sc_items:
                for it in sc_items[:2]:
                    st.markdown(f'<div style="font-size:0.78rem; color:var(--nm-text); padding:0.3rem 0; border-bottom:1px solid var(--nm-divider);"><b>{html.escape(it.get("neutral_citation") or "SC 2025")}</b>: {html.escape(it["title"][:68])}...</div>', unsafe_allow_html=True)
            else:
                st.caption("BNS, BNSS & BSA 2023 active across Indian courts. Check Court Updates for live eSCR & NJDG links.")

        with st.container(border=True):
            st.markdown('<div class="panel-heading">QUICK RESOURCES</div>', unsafe_allow_html=True)
            for p in OFFICIAL_PORTALS[:5]:
                st.markdown(f'<div style="font-size:0.8rem; padding:0.22rem 0;"><a href="{p["url"]}" target="_blank" style="color:var(--nm-accent); text-decoration:none; font-weight:500;">{html.escape(p["name"].split("—")[0].strip())}</a></div>', unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# Dedicated 8-Tab Case Workspace
# ---------------------------------------------------------------------------
def render_case_workspace(ws, client, index, metadata, gen_fn, doc_fn):
    case_obj = get_active_case(ws)
    if not case_obj:
        st.info("No case selected.")
        return

    top_l, top_r = st.columns([4, 1])
    with top_l:
        st.markdown(f"### {case_obj['title']}")
        st.caption(f"{case_obj.get('case_number', '')} · {case_obj.get('court', '')} · Status: {case_obj.get('status', 'Active')}")
    with top_r:
        if st.button("Back to Cases List", use_container_width=True):
            st.session_state.open_case_ws = False
            st.rerun()

    tabs = st.tabs([
        "Overview",
        "Documents",
        "Legal Research",
        "Case Analysis",
        "Arguments",
        "Chronology",
        "Hearings",
        "AI Conversations",
    ])

    # 1. Overview
    with tabs[0]:
        with st.form("case_overview_form"):
            c1, c2 = st.columns(2)
            title = c1.text_input("Case Title", value=case_obj["title"])
            cnum = c2.text_input("Case Number", value=case_obj.get("case_number", ""))
            c3, c4 = st.columns(2)
            court = c3.text_input("Court", value=case_obj.get("court", ""))
            juris = c4.text_input("Jurisdiction", value=case_obj.get("jurisdiction", ""))
            c5, c6 = st.columns(2)
            pet = c5.text_input("Petitioner", value=case_obj.get("petitioner", ""))
            resp = c6.text_input("Respondent", value=case_obj.get("respondent", ""))
            c7, c8, c9 = st.columns(3)
            adv = c7.text_input("Advocates", value=case_obj.get("advocates", ""))
            ctype = c8.text_input("Case Type", value=case_obj.get("case_type", ""))
            status = c9.selectbox("Status", ["Active", "Pending", "Reserved for Judgment", "Disposed"], index=["Active", "Pending", "Reserved for Judgment", "Disposed"].index(case_obj.get("status", "Active")) if case_obj.get("status") in ["Active", "Pending", "Reserved for Judgment", "Disposed"] else 0)
            next_hr = st.text_input("Next Hearing (YYYY-MM-DD)", value=case_obj.get("next_hearing", ""))
            desc = st.text_area("Case Description", value=case_obj.get("description", ""), height=100)
            if st.form_submit_button("Save Case Overview", type="primary"):
                case_obj.update({
                    "title": title, "case_number": cnum, "court": court, "jurisdiction": juris,
                    "petitioner": pet, "respondent": resp, "advocates": adv,
                    "case_type": ctype, "status": status, "next_hearing": next_hr, "description": desc,
                })
                save_workspace(ws)
                st.success("Case overview saved.")

    # 2. Documents
    with tabs[1]:
        up_docs = st.file_uploader("Upload Case Documents (PDF, DOCX, TXT, PNG, JPG)", type=["pdf", "docx", "txt", "png", "jpg", "jpeg"], accept_multiple_files=True, key="case_doc_up")
        cat = st.selectbox("Category for Upload", ["Pleading / Petition", "FIR / Charge Sheet", "Judgment / Order", "Evidence / Notice", "Contract / Agreement"])
        if up_docs and st.button("Process & Add to Case", type="primary"):
            for f in up_docs:
                raw = f.getvalue()
                txt, pg = extract_text_from_upload(f.name, raw, f.type or "")
                if not txt and client:
                    txt = doc_fn(client, f, st.session_state.selected_model) or ""
                doc_entry = {
                    "id": f"doc-{str(uuid.uuid4())[:6]}",
                    "name": f.name,
                    "category": cat,
                    "pages": pg or 1,
                    "uploaded_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
                    "text": txt,
                }
                case_obj.setdefault("documents", []).append(doc_entry)
                ws.setdefault("documents_library", []).append({**doc_entry, "case_title": case_obj["title"]})
            save_workspace(ws)
            st.success(f"Added {len(up_docs)} document(s) to case.")
            st.rerun()

        search_doc_q = st.text_input("Search Case Documents", placeholder="Filter by filename or keyword...")
        docs_list = case_obj.get("documents", [])
        if search_doc_q:
            ql = search_doc_q.lower()
            docs_list = [d for d in docs_list if ql in d["name"].lower() or ql in d.get("text", "").lower()]

        for d in docs_list:
            with st.expander(f"{d['name']} ({d['category']} · {d['pages']} pages)"):
                new_name = st.text_input("Rename", value=d["name"], key=f"ren_{d['id']}")
                c_save, c_del = st.columns([1, 1])
                if c_save.button("Save Name", key=f"sv_{d['id']}"):
                    d["name"] = new_name
                    save_workspace(ws)
                    st.rerun()
                if c_del.button("Delete Document", key=f"del_d_{d['id']}"):
                    case_obj["documents"] = [x for x in case_obj["documents"] if x["id"] != d["id"]]
                    save_workspace(ws)
                    st.rerun()
                st.text_area("Extracted Text Preview", value=d.get("text", "")[:4000], height=180, key=f"prev_{d['id']}")
                q_doc = st.text_input("Ask AI about this document", key=f"qdoc_{d['id']}")
                if q_doc and st.button("Ask", key=f"ask_d_{d['id']}") and client:
                    with st.spinner("Analyzing document..."):
                        ans = run_agentic_pipeline(
                            client, index, metadata, q_doc, agent_name="Case Analyzer",
                            user_role=ws["user_profile"]["role"], active_case=case_obj,
                            ik_token=st.session_state.ik_token, enable_web_search=False,
                            model_name=st.session_state.selected_model, generate_fn=gen_fn,
                            extracted_doc_summary=d.get("text", "")[:6000],
                        )
                    st.markdown(ans["answer"])

    # 3. Case-Scoped Legal Research
    with tabs[2]:
        rq = st.text_input("Search Statutes & Precedents for this Case", value=f"{case_obj.get('case_type', '')} {case_obj.get('description', '')[:80]}")
        if st.button("Run Case Research", type="primary") and client and index:
            with st.spinner("Running Legal Research Agent..."):
                res = run_agentic_pipeline(
                    client, index, metadata, rq, agent_name="Legal Research Agent",
                    user_role=ws["user_profile"]["role"], active_case=case_obj,
                    ik_token=st.session_state.ik_token, enable_web_search=st.session_state.enable_web_search,
                    model_name=st.session_state.selected_model, generate_fn=gen_fn,
                )
            st.markdown(res["answer"])

    # 4. Case Analysis
    with tabs[3]:
        if st.button("Generate / Refresh Case Analysis", type="primary"):
            if not client:
                st.error("GEMINI_API_KEY required.")
            else:
                with st.spinner("Analyzing facts, issues, strengths, weaknesses, and missing evidence..."):
                    case_obj["analysis"] = generate_structured_case_analysis(client, case_obj, st.session_state.selected_model, gen_fn)
                    save_workspace(ws)
                    st.rerun()

        an = case_obj.get("analysis", {})
        if an:
            st.markdown("#### Extracted Facts (From Case Record & Documents)")
            for f in an.get("extracted_facts", []):
                st.markdown(f"- {f}")
            st.divider()
            st.markdown("#### AI-Generated Legal Inferences")
            col_a, col_b = st.columns(2)
            with col_a:
                st.markdown("**Legal Issues**")
                for x in an.get("legal_issues", []):
                    st.markdown(f"- {x}")
                st.markdown("**Applicable Statutory Provisions**")
                for x in an.get("applicable_provisions", []):
                    st.markdown(f"- {x}")
                st.markdown("**Strengths**")
                for x in an.get("strengths", []):
                    st.markdown(f"- {x}")
            with col_b:
                st.markdown("**Weaknesses & Risks**")
                for x in an.get("weaknesses", []):
                    st.markdown(f"- {x}")
                st.markdown("**Missing Evidence**")
                for x in an.get("missing_evidence", []):
                    st.markdown(f"- {x}")
                st.markdown("**Relevant Precedents**")
                for x in an.get("relevant_precedents", []):
                    st.markdown(f"- {x}")
        else:
            st.info("Click 'Generate / Refresh Case Analysis' to extract facts and strategic inferences.")

    # 5. Arguments
    with tabs[4]:
        arg_prompt = st.text_area("Position / Claim to Stress-Test", placeholder="Enter a legal position or opposing claim to generate arguments and rebuttals...")
        if st.button("Generate Arguments & Rebuttals", type="primary") and arg_prompt and client and index:
            with st.spinner("Running Counter-Argument Agent..."):
                res = run_agentic_pipeline(
                    client, index, metadata, arg_prompt, agent_name="Counter-Argument Agent",
                    user_role=ws["user_profile"]["role"], active_case=case_obj,
                    ik_token=st.session_state.ik_token, enable_web_search=st.session_state.enable_web_search,
                    model_name=st.session_state.selected_model, generate_fn=gen_fn,
                )
            case_obj.setdefault("arguments", []).insert(0, {"query": arg_prompt, "response": res["answer"]})
            save_workspace(ws)
        for item in case_obj.get("arguments", []):
            with st.expander(item["query"][:80], expanded=True):
                st.markdown(item["response"])

    # 6. Chronology
    with tabs[5]:
        c_ext, c_exp1, c_exp2 = st.columns([2, 1, 1])
        if c_ext.button("Auto-Extract Chronology from Case & Docs", type="primary", use_container_width=True) and client:
            with st.spinner("Extracting dated events..."):
                extracted = extract_structured_chronology(client, case_obj, st.session_state.selected_model, gen_fn)
                if extracted:
                    case_obj["chronology"] = extracted
                    save_workspace(ws)
                    st.rerun()
        chron = case_obj.get("chronology", [])
        if chron:
            c_exp1.download_button("Export CSV", data=export_csv_bytes(chron, ["date", "event", "source", "page"]), file_name=f"{case_obj['id']}_chronology.csv", mime="text/csv", use_container_width=True)
            md_chron = "\n".join([f"- **{r.get('date')}**: {r.get('event')} ({r.get('source', '')} p.{r.get('page', '')})" for r in chron])
            c_exp2.download_button("Export MD", data=md_chron, file_name=f"{case_obj['id']}_chronology.md", mime="text/markdown", use_container_width=True)
            st.table(chron)
        with st.form("add_chron_event"):
            ce1, ce2, ce3, ce4 = st.columns([1.2, 2.5, 1.2, 0.7])
            d_val = ce1.text_input("Date", placeholder="YYYY-MM-DD")
            e_val = ce2.text_input("Event")
            s_val = ce3.text_input("Source Doc")
            p_val = ce4.text_input("Page", value="1")
            if st.form_submit_button("Add Event") and d_val and e_val:
                case_obj.setdefault("chronology", []).append({"date": d_val, "event": e_val, "source": s_val, "page": p_val})
                save_workspace(ws)
                st.rerun()

    # 7. Hearings
    with tabs[6]:
        for h in case_obj.get("hearings", []):
            st.markdown(f"**{h['date']} {h.get('time', '')}** — {h.get('purpose', 'Hearing')} ({h.get('court', '')}) · Status: `{h.get('reminder_status', 'Pending')}`")
        with st.form("add_hearing_form"):
            hc1, hc2, hc3 = st.columns(3)
            hd = hc1.date_input("Hearing Date", value=date.today())
            ht = hc2.text_input("Time", value="10:30 AM")
            hp = hc3.text_input("Purpose", placeholder="Arguments / Filing")
            if st.form_submit_button("Add Hearing") and hp:
                case_obj.setdefault("hearings", []).append({
                    "id": f"hr-{str(uuid.uuid4())[:6]}",
                    "date": hd.isoformat(),
                    "time": ht,
                    "court": case_obj.get("court", ""),
                    "purpose": hp,
                    "reminder_status": "Pending",
                })
                case_obj["next_hearing"] = hd.isoformat()
                save_workspace(ws)
                st.rerun()

    # 8. Case AI Conversations
    with tabs[7]:
        for m in case_obj.get("conversations", []):
            st.markdown(f"**{m['role'].upper()}**: {m['content']}")
        cq = st.text_input("Ask AI within this Case Workspace", key="case_ws_chat_in")
        if st.button("Send", key="case_ws_chat_send", type="primary") and cq and client and index:
            case_obj.setdefault("conversations", []).append({"role": "user", "content": cq})
            with st.spinner("Analyzing..."):
                res = run_agentic_pipeline(
                    client, index, metadata, cq, agent_name="Case Analyzer",
                    user_role=ws["user_profile"]["role"], active_case=case_obj,
                    chat_history=case_obj["conversations"][:-1],
                    ik_token=st.session_state.ik_token, enable_web_search=st.session_state.enable_web_search,
                    model_name=st.session_state.selected_model, generate_fn=gen_fn,
                )
            case_obj["conversations"].append({"role": "assistant", "content": res["answer"]})
            save_workspace(ws)
            st.rerun()
