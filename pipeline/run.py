"""Keep src/radar.json on the latest Technology Radar.

  python run.py             check thoughtworks.com, rebuild the data if there is a new edition
  python run.py --force     rebuild even if the edition is already the current one

Only facts (names, rings, movement, page numbers), our own notes and links are
saved. Thoughtworks' text is read to write the notes, but never stored.
"""
import argparse
import json
import re
import tempfile
import urllib.request
from pathlib import Path

from extract import body_text, extract

DATA = Path(__file__).resolve().parent.parent / "src" / "radar.json"
SITE = "https://www.thoughtworks.com"
AGENT = {"User-Agent": "Mozilla/5.0 (compatible; radar-edition-check/1.0)"}
TOPICS = {"agentic-ai", "ai-architecture", "ai-models", "software-architecture",
          "cloud-platform", "security", "data", "engineering-practice"}
PROVIDERS = {"aws": r"\b(AWS|Amazon|EKS)\b", "gcp": r"\b(Google Cloud|Gemini|GKE|Vertex AI)\b"}


def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=120) as r:
        return r.read()


def latest_edition():
    """The newest English PDF linked from the radar home page: (id, url)."""
    page = fetch(f"{SITE}/radar").decode("utf-8", "replace")
    links = re.findall(r"/content/dam/thoughtworks/documents/radar/(20\d\d)/(\d\d)/([\w.-]+_en\.pdf)", page)
    if not links:
        raise RuntimeError("No radar PDF link on thoughtworks.com/radar. The page may have changed.")
    year, month, name = max(links)
    return f"{year}-{month}", f"{SITE}/content/dam/thoughtworks/documents/radar/{year}/{month}/{name}"


def merge(raw, notes, pdf_url):
    """Join PDF facts and notes, and refuse anything incomplete."""
    ids = {b["id"] for b in raw["blips"]}
    about = {t["id"]: t["text"] for t in notes["themes"]}
    problems = [f"no note for {i}" for i in ids - set(notes["blips"])]
    problems += [f"no note for theme {t['id']}" for t in raw["themes"] if not about.get(t["id"], "").strip()]
    for i, n in notes["blips"].items():
        if not n["gist"].strip() or not n["takeaway"].strip() or not n["topics"] or set(n["topics"]) - TOPICS:
            problems.append(f"incomplete note for {i}")
    used = [i for k in notes["keyTopics"] for i in k["blips"]] + [s["blip"] for s in notes["startHere"]]
    problems += [f"unknown blip {i}" for i in {*used, *notes["blips"]} - ids]
    if problems:
        raise ValueError("Notes checks failed:\n  " + "\n  ".join(problems))
    return {
        "edition": {**raw["edition"], "pdf": pdf_url,
                    **{k: notes[k] for k in ("headline", "summary", "keyTopics", "startHere")}},
        "themes": [{"id": t["id"], "title": t["title"], "page": t["page"], "text": about[t["id"]], "blips": t["blips"]}
                   for t in raw["themes"]],
        "blips": [{**{k: v for k, v in b.items() if k != "body"}, **notes["blips"][b["id"]],
                   "providers": [p for p, words in PROVIDERS.items() if re.search(words, body_text(b["body"]))]}
                  for b in raw["blips"]],
    }


def save(radar):
    DATA.write_text(json.dumps(radar, ensure_ascii=False, indent=1) + "\n")
    print(f"Saved {radar['edition']['name']} with {len(radar['blips'])} blips")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--force", action="store_true")
    args = p.parse_args()

    found, url = latest_edition()
    current = json.loads(DATA.read_text())["edition"]["id"]
    if found <= current and not args.force:
        return print(f"No new edition. The latest is still {found}.")
    print(f"Reading {url}")
    with tempfile.TemporaryDirectory() as tmp:
        pdf = Path(tmp) / "radar.pdf"
        pdf.write_bytes(fetch(url))
        raw = extract(str(pdf))
    from enrich import enrich
    save(merge(raw, enrich(raw), url))


if __name__ == "__main__":
    main()
