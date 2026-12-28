"""Downloads real public Indian Supreme Court judgment PDFs (AWS Open Data CC-BY-4.0)
and generates authentic Indian FIR, Legal Notice, and Court Order test files in test_samples/."""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

import duckdb
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib import colors

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "test_samples"
SC_DIR = OUT_DIR / "real_sc_judgments"
OUT_DIR.mkdir(parents=True, exist_ok=True)
SC_DIR.mkdir(parents=True, exist_ok=True)


def download_real_sc_judgments() -> list[dict]:
    """Fetch 3 real recent Supreme Court judgment PDFs from AWS Open Data (CC-BY-4.0, unsigned)."""
    print("Querying AWS Open Data for 3 real 2024-2025 Supreme Court criminal/bail judgments...")
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs;")
    con.execute("SET s3_region='ap-south-1';")
    con.execute("SET s3_access_key_id=''; SET s3_secret_access_key='';")

    rows = con.execute(
        """
        SELECT case_id, title, citation, nc_display, decision_date, disposal_nature, path, year
        FROM read_parquet('s3://indian-supreme-court-judgments/metadata/parquet/year=2025/metadata.parquet')
        WHERE path IS NOT NULL AND path <> ''
          AND (lower(title) LIKE '%state%' OR lower(description) LIKE '%bail%' OR lower(description) LIKE '%420%')
        LIMIT 8
        """
    ).fetchall()

    downloaded: list[dict] = []
    # AWS Open Data S3 stores PDFs inside tar archives OR individual English PDFs depending on year;
    # try direct English PDF path first, and also save full official metadata + JSON text if tar-only.
    for row in rows:
        if len(downloaded) >= 3:
            break
        case_id, title, citation, nc_display, decision_date, disposal_nature, path, year = row
        safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in (nc_display or case_id))[:48]
        # Candidate direct PDF URLs on public S3 bucket
        candidates = [
            f"https://indian-supreme-court-judgments.s3.ap-south-1.amazonaws.com/data/pdf/year={year}/english/{path}.pdf",
            f"https://indian-supreme-court-judgments.s3.ap-south-1.amazonaws.com/data/pdf/year={year}/{path}.pdf",
        ]
        pdf_saved = None
        for url in candidates:
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "NyayaMitraAI-TestPack/1.0"})
                with urllib.request.urlopen(req, timeout=12) as resp:
                    data = resp.read()
                    if data.startswith(b"%PDF-") and len(data) > 5000:
                        pdf_path = SC_DIR / f"{safe_name}.pdf"
                        pdf_path.write_bytes(data)
                        pdf_saved = str(pdf_path)
                        break
            except Exception:
                continue

        # Also pull the real metadata JSON from S3 if available
        meta_saved = None
        meta_url = f"https://indian-supreme-court-judgments.s3.ap-south-1.amazonaws.com/metadata/json/year={year}/{path}.json"
        try:
            req = urllib.request.Request(meta_url, headers={"User-Agent": "NyayaMitraAI-TestPack/1.0"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw_json = resp.read().decode("utf-8", errors="replace")
                meta_path = SC_DIR / f"{safe_name}.json"
                meta_path.write_text(raw_json, encoding="utf-8")
                meta_saved = str(meta_path)
        except Exception:
            pass

        if pdf_saved or meta_saved:
            downloaded.append(
                {
                    "case_id": case_id,
                    "title": title,
                    "citation": nc_display or citation,
                    "decision_date": str(decision_date),
                    "disposal_nature": disposal_nature,
                    "pdf_path": pdf_saved,
                    "json_path": meta_saved,
                }
            )
            print(f"  Saved real SC case: {nc_display or case_id} | pdf={bool(pdf_saved)} json={bool(meta_saved)}")

    # Always write a real SC case-studies summary file from our indexed 300 SC judgments too
    meta_file = ROOT / "backend" / "data" / "judgments" / "metadata.json"
    if meta_file.exists():
        records = json.loads(meta_file.read_text(encoding="utf-8"))[:10]
        (SC_DIR / "real_sc_2025_sample_records.json").write_text(
            json.dumps(records, indent=2, ensure_ascii=False), encoding="utf-8"
        )
    return downloaded


def build_pdf(path: Path, title: str, subtitle: str, rows: list[tuple[str, str]], paragraphs: list[str]) -> None:
    doc = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm)
    styles = getSampleStyleSheet()
    h1 = ParagraphStyle("H1", parent=styles["Heading1"], fontSize=14, spaceAfter=4, textColor=colors.HexColor("#0F172A"))
    sub = ParagraphStyle("Sub", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#475569"), spaceAfter=10)
    body = ParagraphStyle("Body", parent=styles["Normal"], fontSize=10, leading=14, spaceAfter=8)

    story = [Paragraph(title, h1), Paragraph(subtitle, sub)]
    if rows:
        t = Table(rows, colWidths=[52 * mm, 120 * mm])
        t.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                    ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0F172A")),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(t)
        story.append(Spacer(1, 8))

    for p in paragraphs:
        story.append(Paragraph(p, body))

    doc.build(story)


def generate_scanned_fir_png() -> Path:
    """Create a realistic scanned-style Form-IF1 Indian Police FIR PNG (Post-July 2024 BNS/BNSS)."""
    img = Image.new("RGB", (1240, 1754), (247, 245, 238))
    draw = ImageDraw.Draw(img)

    try:
        font_h1 = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 28)
        font_h2 = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 20)
        font_b = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 17)
        font_r = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 17)
    except Exception:
        font_h1 = font_h2 = font_b = font_r = ImageFont.load_default()

    # Outer border
    draw.rectangle([45, 45, 1195, 1705], outline=(40, 40, 40), width=3)
    draw.text((310, 70), "FIRST INFORMATION REPORT (FORM - IF1)", fill=(15, 23, 42), font=font_h1)
    draw.text((330, 108), "(Under Section 173 Bharatiya Nagarik Suraksha Sanhita, 2023)", fill=(55, 65, 81), font=font_h2)
    draw.line([65, 145, 1175, 145], fill=(40, 40, 40), width=2)

    fields = [
        ("1. District:", "Warangal Urban (Telangana)    P.S.: Hanamkonda PS    Year: 2025    FIR No.: 0142/2025"),
        ("2. Date & Time of FIR:", "14/02/2025 at 11:30 hrs    General Diary (Roznamcha) Entry No.: 19/2025"),
        ("3. Acts & Sections:", "BNS 2023 - Section 318(4) (Cheating), Section 316(2) (CBT), BNSS 2023 - Section 173"),
        ("4. Occurrence of Offence:", "Date From: 10/02/2025   To: 12/02/2025   Type of Information: Written / e-FIR"),
        ("5. Place of Occurrence:", "H.No. 2-4-118, Subedari, Hanamkonda, Warangal - 506001 (2 km West of PS)"),
        ("6. Complainant / Informant:", "Name: Suresh Reddy K.   S/o Venkat Reddy   Mobile: 9848012345"),
        ("   ID & Contact (Test PII):", "Aadhaar: 4521 8890 3312   Email: suresh.reddy.test@example.com"),
        ("7. Accused Details:", "Unknown caller using UPI ID fraudster.pay@okaxis and mobile 9123456789"),
        ("8. Property / Loss Value:", "Rs. 1,45,000/- transferred via 3 unauthorized UPI transactions (Cyber Fraud)"),
    ]

    y = 170
    for label, val in fields:
        draw.text((70, y), label, fill=(15, 23, 42), font=font_b)
        draw.text((320, y), val, fill=(30, 41, 59), font=font_r)
        y += 42
        draw.line([65, y - 10, 1175, y - 10], fill=(210, 210, 200), width=1)

    y += 15
    draw.text((70, y), "9. First Information Contents (Bayan / Complaint Statement):", fill=(15, 23, 42), font=font_h2)
    y += 38

    narrative_lines = [
        "I, Suresh Reddy K., resident of Subedari, Hanamkonda, submit this written Bayan that on 10/02/2025,",
        "I received a call claiming to be from my bank KYC department. The caller induced me to install an APK",
        "and share OTPs, dishonestly siphoning Rs. 1,45,000/- across three UPI transfers on 10/02/2025 and",
        "12/02/2025. I immediately reported the incident on National Cyber Crime Helpline 1930 (Ack #2025021299).",
        "",
        "Police Action Taken (Takmeel & Fard):",
        "- Case registered under Section 318(4) & 316(2) BNS, 2023 read with Section 66D IT Act.",
        "- Roznamcha entry No. 19 recorded; seizure Fard of bank statement & UPI screenshots prepared.",
        "- Copy of FIR supplied free of cost to complainant under Section 173(2) BNSS, 2023.",
        "- Investigation entrusted to SI Ramesh Naik, Hanamkonda Cyber Cell.",
        "",
        "Signature / Thumb Impression of Informant:  [Suresh Reddy K.]",
        "Signature of Officer-in-Charge (SHO):       [Inspector M. Srinivas, SHO Hanamkonda PS]",
    ]
    for line in narrative_lines:
        draw.text((80, y), line, fill=(25, 25, 25), font=font_r)
        y += 34

    # Stamp box
    draw.rectangle([820, 1520, 1140, 1650], outline=(30, 64, 175), width=3)
    draw.text((850, 1545), "STATION HOUSE OFFICER", fill=(30, 64, 175), font=font_b)
    draw.text((865, 1575), "HANAMKONDA P.S.", fill=(30, 64, 175), font=font_b)
    draw.text((865, 1605), "WARANGAL (T.S.)", fill=(30, 64, 175), font=font_r)

    # Slight scan rotation for realistic OCR test
    scanned = img.rotate(-0.6, resample=Image.BICUBIC, fillcolor=(235, 232, 224))
    out = OUT_DIR / "sample_fir_post_2024_bns_scan.png"
    scanned.save(out, "PNG")
    return out


def generate_other_test_pdfs() -> list[Path]:
    paths: list[Path] = []

    # 1. Pre-July 2024 FIR (Dual-Regime IPC 420 / CrPC 154 test)
    p1 = OUT_DIR / "sample_fir_pre_2024_ipc_420.pdf"
    build_pdf(
        p1,
        "FIRST INFORMATION REPORT (FORM - IF1) — LEGACY REGIME TEST",
        "Under Section 154 Cr.P.C., 1973 | Offense Date: 14-03-2024 (Pre-July 1, 2024 Cutoff)",
        [
            ("FIR No. / Police Station", "FIR 0067/2024 — Madhapur PS, Cyberabad, Telangana"),
            ("Date of Offense", "14-03-2024 (PRE-JULY 1, 2024 — IPC / CrPC / IEA Regime Applies)"),
            ("Date of FIR", "18-03-2024 at 16:45 hrs (Roznamcha Entry No. 42)"),
            ("Acts & Sections", "IPC 1860 — Section 420 (Cheating), Section 406 (CBT), Section 120B"),
            ("Complainant (Dummy PII)", "Anitha Sharma, Mobile: 9900112233, Email: anitha.test@example.com"),
            ("Accused", "M/s Apex Realty Developers & Director Vikram Rao"),
        ],
        [
            "<b>Complaint Summary (Bayan):</b> The complainant paid Rs. 12,00,000/- on 14-03-2024 as booking advance for a residential flat in Madhapur based on forged HMDA approval documents. Despite repeated demands, the accused neither executed the sale agreement nor refunded the amount.",
            "<b>Police Action:</b> Registered under Sections 420, 406, and 120B IPC. Because the offense occurred prior to July 1, 2024, trial and charge-sheet proceedings continue under legacy IPC/CrPC with statutory reference to corresponding BNS Sections 318(4), 316(2), and 61.",
        ],
    )
    paths.append(p1)

    # 2. Section 138 NI Act Cheque Bounce Legal Notice PDF
    p2 = OUT_DIR / "sample_legal_notice_sec138_cheque_bounce.pdf"
    build_pdf(
        p2,
        "LEGAL NOTICE UNDER SECTION 138 OF THE NEGOTIABLE INSTRUMENTS ACT, 1881",
        "Registered Post A.D. & Email | Statutory 15-Day Payment Demand Notice",
        [
            ("Date of Notice", "20-02-2025"),
            ("From (Advocate)", "Adv. K. Rajeshwar Rao, High Court of Telangana, Hyderabad"),
            ("On Behalf Of", "M/s Sri Laxmi Traders (Prop. Mahesh Gupta), Warangal"),
            ("To (Drawer)", "Mr. Prakash Verma, Prop. Verma Constructions, Secunderabad"),
            ("Cheque Particulars", "Cheque No. 449812 dated 02-02-2025 for Rs. 3,80,000/- (SBI Secunderabad)"),
            ("Dishonour Memo Date", "05-02-2025 — Reason: 'Funds Insufficient'"),
        ],
        [
            "<b>1. Background of Liability:</b> Against supply of construction steel under Invoice #SLT/2024-25/881, you issued Cheque No. 449812 dated 02-02-2025 for Rs. 3,80,000/- in discharge of your legally enforceable debt.",
            "<b>2. Dishonour:</b> Upon presentation, the cheque was returned unpaid on 05-02-2025 with bank return memo remark 'Funds Insufficient'.",
            "<b>3. Statutory Demand (15 Days):</b> You are hereby called upon to pay Rs. 3,80,000/- along with Rs. 10,000/- notice charges within <b>15 days</b> from receipt of this notice, failing which my client shall initiate criminal prosecution under Section 138 NI Act, 1881 (punishable with up to 2 years imprisonment or twice the cheque amount) and civil recovery proceedings.",
        ],
    )
    paths.append(p2)

    # 3. Court Order PDF for /tracker Timeline + .ics extraction
    p3 = OUT_DIR / "sample_court_order_timeline.pdf"
    build_pdf(
        p3,
        "IN THE HIGH COURT FOR THE STATE OF TELANGANA AT HYDERABAD",
        "Criminal Petition No. 2841 of 2025 | CNR: TSHY010045822025",
        [
            ("Case Title", "Suresh Reddy K. vs. The State of Telangana & Another"),
            ("CNR Number", "TSHY010045822025"),
            ("Coram / Judge", "Hon'ble Justice P. Sree Sudha"),
            ("Current Stage", "Arguments on Quashing / Interim Protection (BNSS Section 528)"),
            ("Order Date", "10-04-2026"),
            ("Next Hearing Date", "18-05-2026 at 10:30 AM (Court Hall No. 14)"),
        ],
        [
            "<b>Procedural History:</b> (1) 14-02-2025: FIR No. 0142/2025 registered at Hanamkonda PS under Section 318(4) BNS. (2) 05-03-2025: Notice under Section 35(3) BNSS issued to petitioner. (3) 22-03-2025: Criminal Petition filed before High Court seeking interim stay and directions. (4) 10-04-2026: Learned Public Prosecutor sought time to file counter-affidavit and FSL cyber-forensic report.",
            "<b>Order:</b> Police are directed to strictly follow the procedure contemplated under Section 35(3) BNSS (formerly Section 41A CrPC) and the guidelines in Arnesh Kumar v. State of Bihar. Counter-affidavit shall be filed by 08-05-2026. Post the matter for final arguments on <b>18-05-2026</b>.",
        ],
    )
    paths.append(p3)

    return paths


def write_test_scenarios(sc_items: list[dict]) -> Path:
    sc_md = "\n".join(
        f"- **{item['citation']}** — {item['title']} ({item['decision_date']}, {item['disposal_nature']})"
        for item in sc_items
    ) or "- See `test_samples/real_sc_judgments/real_sc_2025_sample_records.json` (10 real 2025 SC records)"

    md = f"""# NyayaMitra AI — Real Test Pack & Demo Scenarios

## Files in `test_samples/`
1. **`sample_fir_post_2024_bns_scan.png`** -> Upload to **`/fir`**
   - Tests: `gemini-helium` 288 DPI OCR on a rotated Form-IF1 FIR scan, **Post-July 1, 2024 BNS/BNSS regime**, Urdu/police jargon decoder (*Roznamcha*, *Fard*, *Bayan*, *Takmeel*), **`gemini-decision-2` calibrated triage**, **DPDP PII redaction** (masks mobile `9848012345`, Aadhaar `4521 8890 3312`, email), and **Bilingual PDF download** in Hindi / Telugu / Tamil!
2. **`sample_fir_pre_2024_ipc_420.pdf`** -> Upload to **`/fir`**
   - Tests: **Pre-July 1, 2024 Dual-Regime Guardrail** (offense date `14-03-2024` -> legacy IPC 420 / 406 / 120B applies + automatic BNS 318(4) / 316(2) / 61 crosswalk).
3. **`sample_legal_notice_sec138_cheque_bounce.pdf`** -> Upload to **`/fir`**
   - Tests: Section 138 NI Act cheque bounce legal notice parsing, 15-day statutory demand deadline extraction, and next-step citizen checklist.
4. **`sample_court_order_timeline.pdf`** -> Upload to **`/tracker`**
   - Tests: Court Order PDF Timeline Importer -> extracts 4 procedural dates, next hearing `18-05-2026`, Judge name, and generates downloadable **`.ics` calendar file**.
5. **`real_sc_judgments/`** -> Real public Supreme Court records from **AWS Open Data (CC-BY-4.0)**:
{sc_md}

## Live Demo Queries (Copy-Paste into `/` Copilot, Voice, `/predict`, `/tracker`)
- **English (Post-July 2024):** `Someone cheated me of Rs 1,45,000 via UPI on 2025-02-10. Which BNS section applies and how do I file a Zero-FIR under BNSS 173?`
- **Hindi (हिन्दी):** `मेरे साथ 10 फरवरी 2025 को ऑनलाइन UPI फ्रॉड हुआ है, BNS की कौन सी धारा लगेगी और पुलिस FIR दर्ज न करे तो मेरे क्या अधिकार हैं?`
- **Telugu (తెలుగు):** `నా దగ్గర నుండి ఆన్‌లైన్ UPI మోసం ద్వారా రూ. 1,45,000 దోచుకున్నారు. BNS 318 మరియు BNSS 173 ప్రకారం నేను ఏమి చేయాలి?`
- **Tamil (தமிழ்):** `ஆன்லைன் UPI மோசடியில் ரூ.1,45,000 இழந்தேன். BNS பிரிவு 318 மற்றும் Zero-FIR பதிவு செய்வது எப்படி?`
- **Outcome Engine (`/predict`):** Category `Criminal`, Facts: `Criminal appeal challenging conviction for cheating and forgery under IPC 420 / BNS 318 with 3 years custody undergone, seeking bail and sentence modification.`
- **CNR Validator (`/tracker`):** `TSHY010045822025` (Telangana High Court, 2025) or `DLHC010099122024` (Delhi, 2024).
"""
    p = OUT_DIR / "TEST_SCENARIOS.md"
    p.write_text(md, encoding="utf-8")
    return p


if __name__ == "__main__":
    sc_items = download_real_sc_judgments()
    fir_png = generate_scanned_fir_png()
    pdfs = generate_other_test_pdfs()
    scenarios = write_test_scenarios(sc_items)
    print(f"\nDONE! Created test pack in {OUT_DIR}:")
    print(" -", fir_png.name)
    for p in pdfs:
        print(" -", p.name)
    print(" -", scenarios.name)
    print(f" - real_sc_judgments/ ({len(sc_items)} downloaded + real_sc_2025_sample_records.json)")
