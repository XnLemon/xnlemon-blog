#!/usr/bin/env python3
"""
Convert Ghost live export JSON -> xnlemon-blog/data/content.js
+ human-readable backups in backup/published/ and backup/drafts/.
"""

import html as html_mod
import json
import math
import os
import re

ROOT = "/Users/xnlemon/xnlemon-blog"
EXPORT_JSON = os.path.join(ROOT, "backup/ghost_export_live.json")
OUT_JS = os.path.join(ROOT, "data/content.js")
PUB_DIR = os.path.join(ROOT, "backup/published")
DRAFT_DIR = os.path.join(ROOT, "backup/drafts")

# Normalize/enrich tags for untagged published posts
FALLBACK_TAGS = {
    "powercontext-openclaw": ["Agent", "Tech"],
    "nekiro-verse-2": ["Tech", "Agent"],
    "something-2": ["随笔"],
    "something": ["随笔"],
    "opensource-note": ["Agent", "随笔"],
    "hui-gui-ji-ben-gong": ["Tech"],
}

TAG_RENAME = {
    "面经专栏": "面经",
}


def rewrite_media(html_str):
    if not html_str:
        return ""
    s = html_str
    # Rewrite __GHOST_URL__/content/images/... and https://xnlemon.top/content/images/...
    s = re.sub(
        r'(?:__GHOST_URL__|https?://(?:www\.)?xnlemon\.top)?/content/images/',
        'assets/uploads/',
        s,
    )
    # Remove srcset & sizes pointing to skipped /size/wXXX/ thumbnails
    s = re.sub(r'\s+srcset="[^"]*"', '', s)
    s = re.sub(r'\s+sizes="[^"]*"', '', s)
    # Ensure external links open cleanly
    s = re.sub(r'<a\s+href="(https?://[^"]+)"(?![^>]*target=)', r'<a href="\1" target="_blank" rel="noopener"', s)
    return s


def extract_toc_and_ids(html_str):
    toc = []
    counter = [0]

    def repl(m):
        tag = m.group(1).lower()
        attrs = m.group(2) or ""
        inner = m.group(3)
        plain = html_mod.unescape(re.sub(r'<[^>]+>', '', inner)).strip()
        if not plain:
            return m.group(0)
        id_m = re.search(r'id="([^"]+)"', attrs)
        if id_m:
            hid = id_m.group(1)
        else:
            counter[0] += 1
            hid = f"sec-{counter[0]}"
            attrs = f'{attrs} id="{hid}"'
        if tag in ("h1", "h2", "h3") and len(toc) < 24:
            toc.append({"id": hid, "title": plain[:60], "level": int(tag[1])})
        return f"<{tag}{attrs}>{inner}</{tag}>"

    updated = re.sub(r'<(h[1-3])([^>]*)>(.*?)</\1>', repl, html_str, flags=re.IGNORECASE | re.DOTALL)
    return updated, toc


def make_excerpt(row):
    if row.get("custom_excerpt"):
        return row["custom_excerpt"].strip()
    plain = (row.get("plaintext") or "").strip()
    lines = [ln.strip() for ln in plain.splitlines() if ln.strip()]
    joined = " ".join(lines)
    joined = re.sub(r'\s+', ' ', joined)
    if len(joined) > 96:
        return joined[:96].rstrip("，。、； ") + "…"
    return joined


def estimate_read_time(row):
    plain = (row.get("plaintext") or "").strip()
    n = len(re.sub(r'\s+', '', plain))
    mins = max(1, math.ceil(n / 380))
    return f"{mins} min"


def normalize_tags(row):
    raw = [TAG_RENAME.get(t, t) for t in (row.get("tags") or [])]
    if not raw:
        raw = FALLBACK_TAGS.get(row["slug"], ["随笔"])
    # Deduplicate preserving order
    seen = set()
    out = []
    for t in raw:
        if t not in seen:
            seen.add(t)
            out.append(t)
    return out


def main():
    with open(EXPORT_JSON, "r", encoding="utf-8") as f:
        rows = json.load(f)

    os.makedirs(PUB_DIR, exist_ok=True)
    os.makedirs(DRAFT_DIR, exist_ok=True)

    essays = []
    about_page = None
    draft_count = 0

    for r in rows:
        slug = r["slug"]
        title = (r.get("title") or "").strip()
        date_str = (r.get("published_at") or r.get("created_at") or "")[:10].replace("-", ".")
        raw_html = rewrite_media(r.get("html") or "")
        body_html, toc = extract_toc_and_ids(raw_html)
        feature_img = rewrite_media(r.get("feature_image") or "") or None
        tags = normalize_tags(r)

        # Save plain-text readable backup for every draft and published post
        md_content = f"# {title}\n\n- Date: {date_str}\n- Status: {r['status']}\n- Type: {r['type']}\n- Tags: {', '.join(tags)}\n- Slug: {slug}\n\n---\n\n{(r.get('plaintext') or '').strip()}\n"
        target_dir = PUB_DIR if r["status"] == "published" else DRAFT_DIR
        fname = f"{date_str.replace('.', '-')}-{slug}.md"
        with open(os.path.join(target_dir, fname), "w", encoding="utf-8") as bf:
            bf.write(md_content)

        if r["status"] != "published":
            draft_count += 1
            continue

        if slug == "coming-soon":
            continue

        if r["type"] == "page" and slug == "about":
            about_page = {
                "id": "about",
                "title": title or "About Me.",
                "date": date_str,
                "bodyHtml": body_html,
                "toc": toc,
            }
            continue

        essays.append(
            {
                "id": slug,
                "title": title,
                "date": date_str,
                "tags": tags,
                "category": tags[0],
                "readTime": estimate_read_time(r),
                "excerpt": make_excerpt(r),
                "featureImage": feature_img,
                "toc": toc,
                "bodyHtml": body_html,
            }
        )

    # Real fragments curated from XnLemon's own short diary / reflections
    fragments = [
        {
            "id": "f-nekiro-rpc",
            "text": "Agent 化以后，很多东西重新演化成了 RPC，只不过调用对象从 Service 变成了 Agent——原来自己做的依旧是 framework，思路清晰中…",
            "date": "2026.08.05",
            "tag": "随笔",
            "essayId": "something-2",
        },
        {
            "id": "f-day3",
            "text": "通过业务的不同去思考架构和选型的不同，让 AI 追问我、我继续追问它，反而更清楚边界在哪里，也更想把项目落实到真正的生产环境里。",
            "date": "2026.03.12",
            "tag": "Daily",
            "essayId": "day3",
        },
        {
            "id": "f-day1",
            "text": "从早九到晚八从图书馆回来之后躺在床上的那种充实感很神秘——希望写下的某一些思考、某一些想法能与正在读这行字的你产生共鸣。",
            "date": "2026.03.10",
            "tag": "Daily",
            "essayId": "day1",
        },
    ]

    blog_data = {
        "fragments": fragments,
        "essays": essays,
        "aboutPage": about_page,
    }

    js_out = (
        "/* Auto-generated from Ghost export by scripts/import-ghost.py */\n"
        "window.BLOG_DATA = "
        + json.dumps(blog_data, ensure_ascii=False, indent=2)
        + ";\n"
    )
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write(js_out)

    print(f"✔ Generated {OUT_JS}: {len(essays)} published posts + About page ({bool(about_page)})")
    print(f"✔ Archived {len(essays)} published posts in backup/published/ and {draft_count} drafts in backup/drafts/")


if __name__ == "__main__":
    main()