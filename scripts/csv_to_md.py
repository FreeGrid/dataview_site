#!/usr/bin/env python3
"""Convert data/papers.csv into Markdown notes with YAML front matter."""
from __future__ import annotations

import csv
import hashlib
import io
import re
import unicodedata
from collections import OrderedDict
from pathlib import Path
from typing import Any, Dict, List

import frontmatter

BASE_DIR = Path(__file__).resolve().parents[1]
# Data/Docs paths
DATA_CSV = BASE_DIR / "data" / "papers.csv"
DOCS_DIR = BASE_DIR / "docs" / "Literature"

FIELD_PATTERNS: Dict[str, List[str]] = {
    "title": ["title", "name", "名称", "题目", "论文"],
    "author": ["author", "authors", "作者"],
    "journal": ["journal", "venue", "期刊"],
    "year": ["year", "date", "年份", "日期"],
    "tags": ["tags", "tag", "标签", "特征"],
    "status": ["status", "rm", "状态"],
    "rating": ["rating", "score", "评分"],
    "abstract": ["abstract", "summary", "一段话概括", "摘要"],
    "note": ["note", "notes", "问题、思考、关键信息", "挑读内容", "备注"],
}


def dict_reader_from_csv() -> csv.DictReader:
    """Return a DictReader that skips comment/label lines before the true header."""
    if not DATA_CSV.exists():
        raise SystemExit(f"Missing CSV: {DATA_CSV}")
    content = DATA_CSV.read_text(encoding="utf-8")
    lines = content.splitlines(keepends=True)
    header_idx: int | None = None
    for idx, line in enumerate(lines):
        # strip BOM on first non-empty line
        stripped = line.lstrip("\ufeff").strip()
        if not stripped:
            continue
        if "," in stripped:
            header_idx = idx
            lines[idx] = lines[idx].lstrip("\ufeff")
            break
    if header_idx is None:
        raise SystemExit("Unable to locate header row in CSV (expected at least one comma).")
    trimmed = "".join(lines[header_idx:])
    return csv.DictReader(io.StringIO(trimmed))


def slugify(value: str | None) -> str:
    value = (value or "").strip()
    normalized = unicodedata.normalize("NFKD", value)
    ascii_only = normalized.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_only.lower()).strip("-")
    if not slug:
        fallback = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
        slug = fallback
    if not slug:
        digest = hashlib.sha1(value.encode("utf-8")).hexdigest()
        slug = f"paper-{digest[:8]}"
    return slug[:80] or "paper"


def normalize_token(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"\s+", "", value.lower())


def build_alias_map(fieldnames: List[str] | None) -> Dict[str, str]:
    if not fieldnames:
        return {}
    alias_map: Dict[str, str] = {}
    normalized_fields = {normalize_token(name): name for name in fieldnames if name}
    for canonical, candidates in FIELD_PATTERNS.items():
        for candidate in candidates:
            needle = normalize_token(candidate)
            if needle in normalized_fields:
                alias_map[normalized_fields[needle]] = canonical
                break
    return alias_map


def split_list(raw: Any) -> List[str]:
    if raw is None:
        return []
    if isinstance(raw, list):
        return [str(item).strip() for item in raw if str(item).strip()]
    bits = re.split(r"[;,、，]", str(raw))
    return [b.strip() for b in bits if b.strip()]


def is_empty(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ""
    if isinstance(value, list):
        return not value
    return False


def coerce_value(key: str, value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, list):
        cleaned_list = [str(item).strip() for item in value if str(item).strip()]
        if key in {"tags", "author"}:
            return cleaned_list
        value = cleaned_list[0] if cleaned_list else None
        if value is None:
            return None
    value = str(value).strip()
    if value == "":
        return None
    if key == "year":
        try:
            return int(value)
        except ValueError:
            return None
    if key == "rating":
        try:
            return float(value)
        except ValueError:
            return None
    if key == "tags":
        return split_list(value)
    if key == "author":
        parts = split_list(value)
        return parts if parts else value
    return value


def build_body(title: str, abstract: str | None, note: str | None) -> str:
    sections: List[str] = [f"# {title or 'Untitled'}", ""]
    if abstract:
        sections.extend(["## Abstract", abstract.strip(), ""])
    if note:
        sections.extend(["## Notes", note.strip(), ""])
    sections.extend(["## Related Reading", "- Add related work or datasets here."])
    return "\n".join(sections).strip() + "\n"


def row_to_front_matter(row: Dict[str, str], alias_map: Dict[str, str]) -> Dict[str, Any]:
    metadata: OrderedDict[str, Any] = OrderedDict()
    for key, value in row.items():
        if key is None:
            if isinstance(value, list):
                for idx, extra in enumerate(value, start=1):
                    metadata[f"extra_{idx}"] = coerce_value(f"extra_{idx}", extra)
            continue
        target_key = alias_map.get(key, key)
        metadata[target_key] = coerce_value(target_key, value)
    title = (metadata.get("title") or "Untitled")
    slug = slugify(str(title))
    filename = f"{slug}.md"
    metadata["__slug"] = slug
    metadata["__filename"] = filename
    return metadata


def write_markdown(metadata: Dict[str, Any]) -> Path:
    title = metadata.get("title") or metadata["__slug"]
    abstract = metadata.get("abstract")
    note = metadata.get("note")
    post = frontmatter.Post(build_body(str(title), abstract, note), **metadata)
    target_path = DOCS_DIR / metadata["__filename"]
    target_path.parent.mkdir(parents=True, exist_ok=True)
    with target_path.open("w", encoding="utf-8") as handle:
        handle.write(frontmatter.dumps(post))
    return target_path


def main() -> None:
    if not DATA_CSV.exists():
        raise SystemExit(f"Missing CSV: {DATA_CSV}")
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    written: List[Path] = []
    reader = dict_reader_from_csv()
    alias_map = build_alias_map(reader.fieldnames)
    for row in reader:
        metadata = row_to_front_matter(row, alias_map)
        path = write_markdown(metadata)
        written.append(path)
    print(f"Wrote {len(written)} Markdown files to {DOCS_DIR}")


if __name__ == "__main__":
    main()
