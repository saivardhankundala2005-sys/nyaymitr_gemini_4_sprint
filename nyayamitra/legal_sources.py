import re
import json
import html
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET


OFFICIAL_PORTALS = [
    {
        "name": "eSCR — Electronic Supreme Court Reports",
        "scope": "Supreme Court Judgments & Neutral Citations",
        "url": "https://digiscr.sci.gov.in/",
        "description": "Official Supreme Court repository of reportable judgments with headnotes and neutral citations.",
    },
    {
        "name": "eCourts Services",
        "scope": "District & High Court Case Status / CNR",
        "url": "https://services.ecourts.gov.in/ecourtindia_v6/",
        "description": "Live case status lookup by CNR number, party name, FIR number, daily orders, and cause lists.",
    },
    {
        "name": "NJDG — District & Taluka Courts",
        "scope": "National Judicial Data Grid (Subordinate Courts)",
        "url": "https://njdg.ecourts.gov.in/njdg_v3/",
        "description": "Real-time pendency, disposal rates, civil vs. criminal split, and age-wise case backlog.",
    },
    {
        "name": "NJDG — High Courts",
        "scope": "National Judicial Data Grid (25 High Courts)",
        "url": "https://njdg.ecourts.gov.in/hcnjdg_v2/",
        "description": "High Court-level filing, disposal, and pendency analytics across India.",
    },
    {
        "name": "NJDG — Supreme Court",
        "scope": "National Judicial Data Grid (SCI)",
        "url": "https://njdg.ecourts.gov.in/scnjdg/",
        "description": "Supreme Court institutional pendency, constitution bench, and disposal statistics.",
    },
    {
        "name": "India Code",
        "scope": "Central & State Statutes",
        "url": "https://www.indiacode.nic.in/",
        "description": "Official digital repository of all Central and State Acts in force, including BNS, BNSS, and BSA.",
    },
    {
        "name": "data.gov.in — Open Government Data",
        "scope": "Public Justice & Governance Datasets",
        "url": "https://www.data.gov.in/",
        "description": "Downloadable CSV/JSON datasets on crime statistics, court infrastructure, and state metrics.",
    },
    {
        "name": "Indian Kanoon",
        "scope": "Case Law & Precedent Search",
        "url": "https://indiankanoon.org/",
        "description": "Searchable archive of Supreme Court, High Court, and Tribunal rulings with citation links.",
    },
]

CASE_TRENDS = [
    {
        "category": "Criminal (BNS / BNSS)",
        "typical_forum": "Judicial Magistrate / Sessions Court",
        "statutes": "Bharatiya Nyaya Sanhita (BNS) 2023, BNSS 2023, BSA 2023",
        "timeline_note": "Zero-FIR / e-FIR mandatory under BNSS Sec. 173; preliminary inquiry 14 days for 3–7 yr offences; chargesheet within 60/90 days.",
        "portal": "https://njdg.ecourts.gov.in/njdg_v3/",
    },
    {
        "category": "Cyber Crime & Financial Fraud",
        "typical_forum": "Cyber Police Station / Adjudicating Officer (IT Act)",
        "statutes": "IT Act 2000 (Sec. 66C, 66D), BNS Sec. 318 (Cheating)",
        "timeline_note": "Immediate freeze window via Helpline 1930 / cybercrime.gov.in within golden hour (first 24 hours) significantly improves recovery.",
        "portal": "https://cybercrime.gov.in/",
    },
    {
        "category": "Civil & Property / Tenancy",
        "typical_forum": "Civil Judge (Junior/Senior Division) / Rent Controller",
        "statutes": "CPC 1908, Specific Relief Act, State Rent Control / Model Tenancy Act",
        "timeline_note": "High pendency in District Courts; interim injunctions (Order XXXIX CPC) typically heard within weeks, final trials span 2–5+ years.",
        "portal": "https://services.ecourts.gov.in/ecourtindia_v6/",
    },
    {
        "category": "Consumer Disputes",
        "typical_forum": "District / State / National Consumer Commission (DCDRC/NCDRC)",
        "statutes": "Consumer Protection Act, 2019",
        "timeline_note": "E-filing via edaakhil.nic.in; statutory target of 3–5 months for disposal without complex lab testing.",
        "portal": "https://edaakhil.nic.in/",
    },
    {
        "category": "Family & Matrimonial",
        "typical_forum": "Family Court / Judicial Magistrate (DV Act / Maintenance)",
        "statutes": "BNSS Sec. 144 (Maintenance), Protection of Women from Domestic Violence Act 2005",
        "timeline_note": "Mandatory mediation/counseling stage first; interim maintenance orders generally decided within 60–90 days.",
        "portal": "https://njdg.ecourts.gov.in/njdg_v3/",
    },
    {
        "category": "Constitutional & Writ Remedies",
        "typical_forum": "High Court (Art. 226) / Supreme Court (Art. 32)",
        "statutes": "Constitution of India (Part III Fundamental Rights)",
        "timeline_note": "Urgent Habeas Corpus / stay matters listed within days; regular writ petitions depend on High Court docket backlog.",
        "portal": "https://digiscr.sci.gov.in/",
    },
]


def search_indian_kanoon(query, token, max_results=5):
    """Query the Indian Kanoon REST API for matching Indian court judgments."""
    if not token or not query:
        return [], None

    encoded_q = urllib.parse.quote(query)
    url = f"https://api.indiankanoon.org/search/?formInput={encoded_q}&pagenum=0"
    req = urllib.request.Request(
        url,
        method="POST",
        headers={
            "Authorization": f"Token {token.strip()}",
            "Accept": "application/json",
            "User-Agent": "NyayaMitraAI/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        docs = data.get("docs", [])[:max_results]
        results = []
        for d in docs:
            tid = d.get("tid")
            title = re.sub(r"<[^>]+>", "", d.get("title", "Untitled Judgment"))
            headline = re.sub(r"<[^>]+>", "", d.get("headline", ""))
            results.append({
                "tid": tid,
                "title": title,
                "headline": headline,
                "docsource": d.get("docsource", "Indian Court"),
                "publishdate": d.get("publishdate", ""),
                "url": f"https://indiankanoon.org/doc/{tid}/" if tid else "https://indiankanoon.org/",
            })
        return results, None
    except Exception as e:
        return [], str(e)


def fetch_sc_judgments_aws(year=2025, query="", max_keys=40, limit=12):
    """Fetch Indian Supreme Court judgment metadata from AWS Open Data S3 (no auth required)."""
    bucket_base = "https://indian-supreme-court-judgments.s3.ap-south-1.amazonaws.com"
    list_url = f"{bucket_base}/?list-type=2&prefix=metadata/json/year={int(year)}/&max-keys={int(max_keys)}"
    try:
        with urllib.request.urlopen(list_url, timeout=10) as resp:
            root = ET.fromstring(resp.read())
        ns = {"s3": "http://s3.amazonaws.com/doc/2006-03-01/"}
        keys = [
            c.find("s3:Key", ns).text
            for c in root.findall("s3:Contents", ns)
            if c.find("s3:Key", ns) is not None and c.find("s3:Key", ns).text.endswith(".json")
        ]
    except Exception as e:
        return [], str(e)

    query_terms = [t.lower() for t in query.split() if len(t) > 2] if query else []
    results = []

    for key in keys:
        if len(results) >= limit:
            break
        try:
            with urllib.request.urlopen(f"{bucket_base}/{key}", timeout=8) as resp:
                item = json.loads(resp.read().decode("utf-8"))
            raw_html = item.get("raw_html", "")
            clean_text = re.sub(r"<[^>]+>", " ", raw_html)
            clean_text = html.unescape(re.sub(r"\s+", " ", clean_text)).strip()

            if query_terms and not any(term in clean_text.lower() for term in query_terms):
                continue

            results.append({
                "title": clean_text[:180] + ("..." if len(clean_text) > 180 else ""),
                "neutral_citation": item.get("nc_display", ""),
                "year": item.get("citation_year", str(year)),
                "path": item.get("path", ""),
                "s3_key": key,
                "escr_url": "https://digiscr.sci.gov.in/",
            })
        except Exception:
            continue

    return results, None


def search_indian_legal_web(query, max_results=5):
    """Free live web search via DuckDuckGo scoped to authoritative Indian legal portals."""
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        return []

    scoped_query = (
        f"{query} (site:indiankanoon.org OR site:digiscr.sci.gov.in "
        f"OR site:ecourts.gov.in OR site:indiacode.nic.in OR site:livelaw.in)"
    )
    results = []
    try:
        with DDGS() as ddgs:
            for r in ddgs.text(scoped_query, region="in-en", max_results=max_results):
                results.append({
                    "title": r.get("title", "Indian Legal Source"),
                    "url": r.get("href", ""),
                    "snippet": r.get("body", ""),
                })
    except Exception:
        return []
    return [r for r in results if r.get("url")]
