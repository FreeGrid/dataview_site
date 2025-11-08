#!/usr/bin/env python3
"""Scan docs/Literature and build docs/assets/papers.json for the Dataview runtime."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List
from urllib.parse import quote

import frontmatter

BASE_DIR = Path(__file__).resolve().parents[1]
DOCS_DIR = BASE_DIR / "docs"
LITERATURE_DIR = DOCS_DIR / "Literature"
OUTPUT_JSON = DOCS_DIR / "assets" / "papers.json"
MKDOCS_CONFIG = BASE_DIR / "mkdocs.yml"
NAV_START_TOKEN = "# LITERATURE_NAV_START"
NAV_END_TOKEN = "# LITERATURE_NAV_END"


def ensure_list(value: Any) -> List[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        bits = [part.strip() for part in re.split(r"[;,]", value) if part.strip()]
        return bits or [value]
    return [value]


def coerce_number(value: Any, cast) -> Any:
    if value is None:
        return None
    try:
        return cast(value)
    except (ValueError, TypeError):
        return None


def build_page_path(rel_path: Path) -> str:
    stemmed = rel_path.with_suffix("")
    encoded_parts = [quote(part) for part in stemmed.parts]
    return "/" + "/".join(encoded_parts) + "/"


def sanitize_title(raw: str | None, fallback: str) -> str:
    title = (raw or fallback or "Untitled").strip()
    if not title:
        title = fallback
    return " ".join(title.split())


def update_nav(records: List[Dict[str, Any]]) -> None:
    if not MKDOCS_CONFIG.exists():
        return
    try:
        text = MKDOCS_CONFIG.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    try:
        start_idx = next(i for i, line in enumerate(text) if NAV_START_TOKEN in line)
        end_idx = next(i for i, line in enumerate(text) if NAV_END_TOKEN in line)
    except StopIteration:
        return
    if end_idx < start_idx:
        return
    indent = ""
    if text[start_idx].startswith(" "):
        indent = text[start_idx][: text[start_idx].index("#")]
    entries: List[str] = []
    sorted_records = sorted(
        records,
        key=lambda rec: (
            0 if str(rec.get("source_path", "")).lower().endswith("index.md") else 1,
            str(rec.get("title") or "").lower(),
        ),
    )
    for record in sorted_records:
        rel_path = record.get("source_path")
        if not rel_path:
            continue
        title = sanitize_title(record.get("title"), Path(rel_path).stem.replace("-", " ").title())
        safe_title = title.replace('"', '\\"')
        entries.append(f"{indent}- \"{safe_title}\": {rel_path}")
    new_lines = text[: start_idx + 1] + entries + text[end_idx:]
    MKDOCS_CONFIG.write_text("\n".join(new_lines) + "\n", encoding="utf-8")


def main() -> None:
    if not LITERATURE_DIR.exists():
        raise SystemExit(f"Missing directory: {LITERATURE_DIR}")
    records: List[Dict[str, Any]] = []
    for md_file in sorted(LITERATURE_DIR.rglob("*.md")):
        post = frontmatter.load(md_file)
        metadata = dict(post.metadata or {})
        if not metadata.get("title"):
            metadata["title"] = md_file.stem.replace("-", " ").title()
        metadata["tags"] = ensure_list(metadata.get("tags"))
        metadata["year"] = coerce_number(metadata.get("year"), int)
        metadata["rating"] = coerce_number(metadata.get("rating"), float)
        metadata.setdefault("__filename", md_file.name)
        metadata.setdefault("__slug", md_file.stem)
        rel_path = md_file.relative_to(DOCS_DIR)
        metadata["source_path"] = str(rel_path).replace("\\", "/")
        metadata["path"] = build_page_path(rel_path)
        records.append(metadata)
    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_JSON.write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    update_nav(records)
    print(f"Wrote {len(records)} rows to {OUTPUT_JSON}")


if __name__ == "__main__":
    main()
