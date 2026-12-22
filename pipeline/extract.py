"""Turn a Thoughtworks Technology Radar PDF into structured JSON.

No AI here on purpose: ring, position, new/moved status and text are read
straight from the PDF, so they cannot be made up. Anything that does not add up
raises an error instead of publishing a half-right edition.

Usage: python extract.py radar.pdf out.json
"""
import json
import re
import sys
import unicodedata

import pymupdf

QUADRANTS = {
    "techniques": "techniques",
    "platforms": "platforms",
    "tools": "tools",
    "languages and frameworks": "languages-and-frameworks",
}
# Which way each quadrant sits from the centre of the drawing (x, y).
SIDE = {"techniques": (-1, -1), "platforms": (-1, 1), "tools": (1, -1), "languages-and-frameworks": (1, 1)}
# "Hold" was renamed "Caution"; older volumes still say Hold.
RINGS = {"adopt": "adopt", "trial": "trial", "assess": "assess", "caution": "caution", "hold": "caution"}
MONTHS = "January February March April May June July August September October November December".split()


def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def clean(s):
    return re.sub(r"\s+", " ", s).strip()


def body_text(body):
    return " ".join(r["t"] for p in body for r in p)


def lines_of(page):
    """Text lines in reading order, split into runs of [text, url]."""
    links = [(pymupdf.Rect(l["from"]), l["uri"]) for l in page.get_links() if l.get("uri")]
    out = []
    for block in page.get_text("rawdict")["blocks"]:
        for line in block.get("lines", []):
            chars = [(c["c"], c["bbox"], s) for s in line["spans"] for c in s["chars"]]
            if not chars:
                continue
            runs = []
            for ch, box, _ in chars:
                mid = pymupdf.Point((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)
                url = next((u for r, u in links if mid in r), None)
                if runs and runs[-1][1] == url:
                    runs[-1][0] += ch
                else:
                    runs.append([ch, url])
            out.append({
                "text": "".join(c[0] for c in chars),
                "runs": runs,
                "size": chars[0][2]["size"],
                "font": chars[0][2]["font"],
                "page": page.number + 1,
                "y0": line["bbox"][1],
                "y1": line["bbox"][3],
            })
    return out


def paragraphs(lines):
    """Join wrapped lines into paragraphs, each a list of {t: text, u?: url}."""
    paras, prev = [], None
    for ln in lines:
        if prev is None:
            new = True
        elif ln["page"] == prev["page"]:
            new = ln["y0"] - prev["y1"] > 4
        else:
            new = clean(prev["text"])[-1:] in ".!?:"
        if new:
            paras.append([])
        para = paras[-1]
        if para and not para[-1][0].endswith((" ", "-", "/")):
            para.append([" ", None])
        para.extend([t, u] for t, u in ln["runs"])
        prev = ln
    return [r for r in (tidy(p) for p in paras) if r]


def tidy(runs):
    # A link that wraps over two lines leaves a bare space between its halves.
    for i in range(1, len(runs) - 1):
        if not runs[i][0].strip() and runs[i - 1][1] and runs[i - 1][1] == runs[i + 1][1]:
            runs[i][1] = runs[i - 1][1]
    merged = []
    for text, url in runs:
        if merged and merged[-1][1] == url:
            merged[-1][0] += text
        else:
            merged.append([text, url])
    out = []
    for text, url in merged:
        text = re.sub(r"\s+", " ", text)
        if url:  # keep spaces outside the link
            core = text.strip()
            parts = [[" " if text[:1] == " " else "", None], [core, url], [" " if text[-1:] == " " else "", None]]
        else:
            parts = [[text, None]]
        for t, u in parts:
            if not t:
                continue
            if out and out[-1][1] == u:
                out[-1][0] = re.sub(r" +", " ", out[-1][0] + t)
            else:
                out.append([t, u])
    if out:
        out[0][0] = out[0][0].lstrip()
        out[-1][0] = out[-1][0].rstrip()
    return [{"t": t, "u": u} if u else {"t": t} for t, u in out if t]


def markers(page, numbers):
    """Blip number -> (centre, status, arc box), read from the radar drawing."""
    dots, halos, arcs = [], [], []
    for g in page.get_drawings():
        kinds = [i[0] for i in g["items"]]
        r = g["rect"]
        if g.get("fill") and set(kinds) == {"c"} and 6 < r.width < 22 and 6 < r.height < 22:
            {4: dots, 8: halos, 6: arcs}.get(len(kinds), []).append(r)

    def centre(r):
        return (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2

    def close(rects, x, y, limit):
        return [r for r in rects if abs(centre(r)[0] - x) < limit and abs(centre(r)[1] - y) < limit]

    found = {}
    for w in page.get_text("words"):
        if not w[4].isdigit() or int(w[4]) not in numbers:
            continue
        point = pymupdf.Point((w[0] + w[2]) / 2, (w[1] + w[3]) / 2)
        dot = next((r for r in dots if point in r), None)
        if dot is None:
            continue
        x, y = centre(dot)
        near_arcs = close(arcs, x, y, 8)
        if close(halos, x, y, 1):
            found[int(w[4])] = ((x, y), "new", None)
        elif near_arcs:
            found[int(w[4])] = ((x, y), "moved", centre(near_arcs[0]))
        else:
            found[int(w[4])] = ((x, y), "unchanged", None)
    return found


def read_items(doc):
    """Walk the pages and collect blips and themes by their heading style."""
    blips, themes, blip, theme, quadrant, in_themes = [], [], None, None, None, False
    for page in doc:
        lines = lines_of(page)
        titles = [clean(l["text"]).lower() for l in lines if l["size"] >= 14.9]
        q = next((QUADRANTS[t] for t in titles if t in QUADRANTS), None)
        if q:
            if q != quadrant:
                blip = None
            quadrant, in_themes = q, False
        elif titles:
            in_themes = "themes" in titles
        for ln in lines:
            text = clean(ln["text"])
            is_heading = "Bitter" in ln["font"] and 12.5 <= ln["size"] < 14.9
            is_body = 9.5 <= ln["size"] <= 10.5
            if not text:
                continue
            if quadrant and is_heading:
                m = re.match(r"^(\d{1,3})\.\s*(.+)$", text)
                if m:
                    blip = {"number": int(m[1]), "name": m[2], "quadrant": quadrant, "ring": None,
                            "page": ln["page"], "lines": []}
                    blips.append(blip)
                elif blip and not blip["ring"]:
                    blip["name"] += " " + text  # heading wrapped onto a second line
            elif quadrant and blip:
                if blip["ring"] is None and text.lower() in RINGS:
                    blip["ring"] = RINGS[text.lower()]
                elif is_body and blip["ring"]:
                    blip["lines"].append(ln)
            elif in_themes and "Bitter" in ln["font"] and 12.5 <= ln["size"] < 20:
                theme = {"title": text, "page": ln["page"], "lines": []}
                themes.append(theme)
            elif in_themes and theme and is_body:
                theme["lines"].append(ln)
    return blips, themes


def find_mentions(body, blips, own=None):
    """Blips a text refers to: by radar link, or by exact name."""
    by_id = {b["id"] for b in blips}
    text = body_text(body)
    ids = []
    for p in body:
        for r in p:
            m = re.search(r"thoughtworks\.com/(?:[a-z-]+/)?radar/[a-z-]+/([a-z0-9-]+)", r.get("u", ""))
            if m and m[1] in by_id:
                ids.append(m[1])
    for b in blips:
        name = re.sub(r"\s*\(.*?\)$", "", b["name"])
        # Product names such as Pi or Act are ordinary words unless capitalised.
        flags = re.I if b["quadrant"] == "techniques" else 0
        if len(name) > 3 and re.search(rf"(?<![\w-]){re.escape(name)}s?(?![\w-])", text, flags):
            ids.append(b["id"])
    return [i for i in dict.fromkeys(ids) if i != own]


def extract(path):
    doc = pymupdf.open(path)
    cover = doc[0].get_text()
    vol = re.search(r"Vol(?:ume|\.)?\s*(\d+)", cover)
    date = re.search(rf"({'|'.join(MONTHS)})\s+(20\d\d)", cover)
    if not vol or not date:
        raise ValueError("The cover page has no volume number or date")

    blips, themes = read_items(doc)
    for item in blips + themes:
        item["body"] = paragraphs(item.pop("lines"))
        item["id"] = slugify(item.get("name") or item["title"])
    by_number = {b["number"]: b for b in blips}

    # The full radar is the page where the most blip numbers sit on dots.
    marks = max((markers(p, by_number) for p in doc), key=len)
    if marks:
        def middle(axis):
            low = [m[0][axis] for n, m in marks.items() if SIDE[by_number[n]["quadrant"]][axis] < 0]
            high = [m[0][axis] for n, m in marks.items() if SIDE[by_number[n]["quadrant"]][axis] > 0]
            return (max(low) + min(high)) / 2
        cx, cy = middle(0), middle(1)
        for n, ((x, y), status, arc) in marks.items():
            by_number[n]["status"] = status
            if arc:  # the arc is drawn on the side the blip moved towards
                nearer = (arc[0] - cx) ** 2 + (arc[1] - cy) ** 2 < (x - cx) ** 2 + (y - cy) ** 2
                by_number[n]["moved"] = "in" if nearer else "out"

    for b in blips:
        b["mentions"] = find_mentions(b["body"], blips, b["id"])
    for t in themes:
        t["blips"] = find_mentions(t["body"], blips)

    check(doc, blips, themes, marks)
    return {
        "edition": {
            "id": f"{date[2]}-{MONTHS.index(date[1]) + 1:02d}",
            "volume": int(vol[1]),
            "name": f"{date[1]} {date[2]}",
        },
        "themes": themes,
        "blips": sorted(blips, key=lambda b: b["number"]),
    }


def read_index(doc):
    """The PDF lists every blip a second time up front; use it as a cross-check."""
    index = {}
    for page in doc.pages(0, min(20, doc.page_count)):
        text = page.get_text()
        if len(re.findall(r"^\d{1,3}\.\s*$", text, re.M)) < 20:
            continue
        ring, rows = None, [clean(x) for x in text.split("\n")]
        for i, row in enumerate(rows[:-1]):
            ring = RINGS.get(row.lower(), ring)
            m = re.match(r"^(\d{1,3})\.\s*(.*)$", row)  # name is on this row or the next
            if m and ring:
                index.setdefault(int(m[1]), (ring, m[2] or rows[i + 1]))
    return index


def check(doc, blips, themes, marks):
    problems = []
    nums = [b["number"] for b in blips]
    if sorted(nums) != list(range(1, len(nums) + 1)):
        problems.append(f"blip numbers are not 1..{len(nums)}: {nums}")
    if len(nums) < 60:
        problems.append(f"only {len(nums)} blips found")
    if len({b["id"] for b in blips}) != len(blips):
        problems.append("two blips share an id")
    if len({b["quadrant"] for b in blips}) != 4:
        problems.append("not all four quadrants were found")
    if not themes:
        problems.append("no themes found")
    index = read_index(doc)
    for b in blips:
        label = f"{b['number']} {b['name']}"
        if not b["ring"]:
            problems.append(f"{label} has no ring")
        if len(body_text(b["body"])) < 150:
            problems.append(f"{label} has too little text")
        if b["number"] not in marks:
            problems.append(f"{label} is not on the radar drawing")
        ring, start = index.get(b["number"], (None, None))
        if ring is None:
            problems.append(f"{label} is missing from the PDF index")
        elif ring != b["ring"] or not b["name"].startswith(start):
            problems.append(f"{label} ({b['ring']}) disagrees with the PDF index: {start} ({ring})")
    if problems:
        raise ValueError("Extraction checks failed:\n  " + "\n  ".join(problems))


if __name__ == "__main__":
    data = extract(sys.argv[1])
    with open(sys.argv[2], "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    e = data["edition"]
    print(f"{e['name']} (Volume {e['volume']}): {len(data['blips'])} blips, {len(data['themes'])} themes")
