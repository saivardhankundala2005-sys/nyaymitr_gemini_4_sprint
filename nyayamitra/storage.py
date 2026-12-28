import os
import io
import csv
import json
import uuid
import html
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime
from pypdf import PdfReader
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer

WORKSPACE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".workspace_data.json")


def default_cases():
    return []


def default_workspace():
    return {
        "user_profile": {
            "name": "Sai Vardhan",
            "role": "Lawyer",
            "onboarded": False,
        },
        "cases": [],
        "active_case_id": None,
        "documents_library": [],
        "research_collection": [],
        "drafts": [],
        "deadlines": [],
        "conversations": [
            {
                "id": "conv-default",
                "title": "New Conversation",
                "updated_at": datetime.now().isoformat(),
                "messages": [],
            }
        ],
        "active_conv_id": "conv-default",
    }


def load_workspace(workspace_path=None):
    target = workspace_path or WORKSPACE_FILE
    if os.path.exists(target):
        try:
            with open(target, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and "cases" in data:
                base = default_workspace()
                for k, v in base.items():
                    if k not in data:
                        data[k] = v
                return data
        except Exception:
            pass
    return default_workspace()


def save_workspace(ws, workspace_path=None):
    target = workspace_path or WORKSPACE_FILE
    try:
        with open(target, "w", encoding="utf-8") as f:
            json.dump(ws, f, ensure_ascii=False, indent=2)
    except Exception:
        pass


def extract_text_from_upload(filename: str, raw_bytes: bytes, mime_type: str = ""):
    """Extract text and page count from PDF, DOCX, or TXT/MD files."""
    lower = filename.lower()
    if lower.endswith(".pdf") or mime_type == "application/pdf":
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            pages = []
            for idx, page in enumerate(reader.pages):
                txt = (page.extract_text() or "").strip()
                if txt:
                    pages.append(f"[Page {idx + 1}]\n{txt}")
            return "\n\n".join(pages), len(reader.pages)
        except Exception:
            return "", 0
    if lower.endswith(".docx") or "wordprocessingml" in mime_type:
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
            paragraphs = []
            for p in root.findall(".//w:p", ns):
                texts = [t.text for t in p.findall(".//w:t", ns) if t.text]
                if texts:
                    paragraphs.append("".join(texts))
            return "\n".join(paragraphs), max(1, len(paragraphs) // 25)
        except Exception:
            return "", 0
    if lower.endswith((".txt", ".md")):
        try:
            return raw_bytes.decode("utf-8", errors="replace"), 1
        except Exception:
            return "", 0
    return "", 0


def export_pdf_bytes(title: str, body_text: str) -> bytes:
    """Generate a clean formatted PDF document using ReportLab."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, rightMargin=48, leftMargin=48, topMargin=48, bottomMargin=48)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("NyayaTitle", parent=styles["Heading1"], fontSize=15, spaceAfter=12)
    body_style = ParagraphStyle("NyayaBody", parent=styles["Normal"], fontSize=10, leading=14, spaceAfter=6)

    story = [Paragraph(html.escape(title), title_style), Spacer(1, 6)]
    for line in body_text.splitlines():
        clean = line.strip()
        if not clean:
            story.append(Spacer(1, 6))
        else:
            story.append(Paragraph(html.escape(clean), body_style))
    doc.build(story)
    return buf.getvalue()


def export_docx_bytes(title: str, body_text: str) -> bytes:
    """Generate a valid minimal DOCX (OOXML) file using Python stdlib zipfile."""
    buf = io.BytesIO()
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '</Types>'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/>'
        '</Relationships>'
    )

    paras = [f"<w:p><w:r><w:rPr><w:b/><w:sz w:val=\"28\"/></w:rPr><w:t>{html.escape(title)}</w:t></w:r></w:p>"]
    for line in body_text.splitlines():
        paras.append(f"<w:p><w:r><w:t xml:space=\"preserve\">{html.escape(line)}</w:t></w:r></w:p>")

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:body>' + "".join(paras) + '<w:sectPr/></w:body></w:document>'
    )

    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/document.xml", document_xml)
    return buf.getvalue()


def export_csv_bytes(rows: list, headers: list) -> bytes:
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=headers, extrasaction="ignore")
    writer.writeheader()
    for r in rows:
        writer.writerow(r)
    return buf.getvalue().encode("utf-8")
