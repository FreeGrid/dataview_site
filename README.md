# paper_dataview_site

Transform the knowledge base currently managed in the table into individual Markdown files for each line. Display the knowledge table on a webpage and list the notes corresponding to each line. Take knowledge in csv, convert them to YAML-rich documents, and surface the whole corpus as interactive comparison tables—no Obsidian required. This repo bundles everything needed to go from CSV → Markdown → JSON → MkDocs:

1. **Capture**: keep a structured CSV (`data/papers.csv`) with columns like title/author/year/tags/notes. Unknown columns are welcome; they’ll survive the pipeline.
2. **Compile**: run `uv run scripts/csv_to_md.py` to convert each row into a Markdown note under `docs/Literature/` with YAML front matter and a templated body.
3. **Index**: run `uv run scripts/build_index.py` to parse every note, emit `docs/assets/papers.json`, and regenerate the Literature section of `mkdocs.yml`.
4. **Render**: serve the site with MkDocs + Material, where a Dataview-inspired JS/CSS pair turns fenced ```dataview``` blocks into Excel-style tables (search, filters, pagination, CSV export).

Because the workflow is deterministic and code-driven, you can treat the repo as a one-stop “Markdown → web dashboard” builder for literature reviews, research trackers, or any dataset with structured front matter. The navigation always includes the **Overview** page (served at `/overview/`), `index.md`, and the auto-generated list of `docs/Literature/*.md` files, so browsing never breaks after regenerating notes.

## Quick Start

1. **Clone & set up Python (via uv)**
   ```bash
   uv venv
   source .venv/bin/activate  # or .venv\Scripts\activate on Windows
   uv pip install -r requirements.txt  # or: uv sync
   ```
2. **Generate Markdown notes from the CSV (optional but deterministic)**
   ```bash
   uv run scripts/csv_to_md.py
   ```
3. **Build the JSON index for the runtime**
   ```bash
   uv run scripts/build_index.py
   ```
4. **Serve or build the MkDocs site**
   ```bash
   uvx --with mkdocs-material mkdocs serve -a localhost:8001      # live preview at http://127.0.0.1:8000/
   mkdocs build      # emits static site/ folder
   mkdocs gh-deploy  # optional GitHub Pages deployment
   ```
   > The MkDocs config already wires `extra_css: [assets/dataview.css]` and `extra_javascript: [assets/dataview.js]`, so no extra steps are required—just hit `http://127.0.0.1:8000/overview/` and you’ll see the styled, interactive table.

## Managing dependencies with uv

- All runtime dependencies live in `pyproject.toml`, so `uv add <package>` (or `uv remove <package>`) now works out of the box. Example:
  ```bash
  uv add python-frontmatter
  ```
- `requirements.txt` mirrors the same set for folks who prefer requirements files—if you change dependencies with `uv add`, update `requirements.txt` to match (the list is intentionally tiny).
- Prefer a single command to provision everything? Run `uv sync` after `uv venv` instead of `uv pip install -r requirements.txt`.

## CSV ➜ Markdown workflow

- Source of truth: `data/papers.csv` (UTF-8, header row). Add/rename columns freely—the pipeline preserves unknown keys and auto-detects localized headers (e.g., `题目`, `名称`, `期刊`) for core fields like title/author/year/tags.
- `uv run scripts/csv_to_md.py` will:
  - Slugify the title to create filenames and `__slug` metadata (handles unicode fallbacks, encodes `#` safely).
  - Normalize data types: `year` → `int`, `rating` → `float`, `tags`/`author` → arrays split by `,` or `;`.
  - Emit Markdown files under `docs/Literature/` with YAML front matter plus lightweight body sections (Abstract / Notes / Related Reading).
- Edit Markdown notes manually at any time—re-running the script is deterministic and will recreate the files from the CSV (make a backup if you hand-edit generated files).

### Navigation & MkDocs warnings

- `nav:` is defined as `Overview`, `Home`, then an auto-generated list of every Markdown file in `docs/Literature/`. The list refreshes whenever you run `uv run scripts/build_index.py`, so `uvx --with mkdocs-material mkdocs serve -a localhost:8001`visiting `http://localhost:8000/overview/` (or `:8001`) lands on the Dataview dashboard while the sidebar always reflects the latest notes.
- If MkDocs ever warns about nav entries, rerun `uv run scripts/build_index.py` to regenerate both `docs/assets/papers.json` **and** the Literature nav block.

## Metadata index

- `uv run scripts/build_index.py` walks `docs/Literature/**/*.md`, parses YAML via `python-frontmatter`, and writes `docs/assets/papers.json`.
- Each record keeps *all* front matter keys plus helper fields:
  - `path`: site-relative URL (already URL-encoded for `#`, spaces, etc.).
  - `source_path`: docs-relative path (e.g., `Literature/my-paper.md`).
  - `__slug` / `__filename`: matches the slug used during CSV conversion.
- The Dataview runtime reads this JSON at build/serve time, so remember to rebuild the index whenever front matter changes. This is also when the Literature nav gets regenerated, keeping the sidebar in sync with the files on disk.

## Dataview mini-DSL

Place fenced code blocks with the `dataview` language anywhere in your docs (see `docs/overview.md`). Example:

```dataview
TABLE
  year AS "Year",
  title AS "Title",
  author AS "Authors",
  status AS "Status",
  rating AS "Rating",
  join(tags, ", ") AS "Tags"
FROM "Literature"
WHERE year
SORT year DESC, rating DESC
```

Supported syntax:

- `TABLE …` — one or more expressions separated by commas.
  - field projections: `title AS "Title"`
  - joins: `join(tags, ", ")`
  - graceful warning for `count()` (aggregation not implemented yet).
- `FROM "Subfolder"` — notes whose docs-relative path starts with that folder.
- `WHERE` clauses
  - truthy fields: `WHERE year`
  - equality: `WHERE status = "To Read"`
  - membership: `WHERE includes(tags, "LLM")`
- `SORT field1 DESC, field2 ASC` — default ASC.

See `scripts/test_parser_samples.md` for miniature parser fixtures.

## Runtime table UX

The vanilla JS runtime (`docs/assets/dataview.js`) replaces each block with a live table sourced from `papers.json`:

- Sticky header & sticky first column for wide datasets.
- Toolbar with global search, show/hide columns, column-filter toggle, CSV export, rows-per-page selector, and density toggle.
- Client-side pagination, multi-column sort via Shift+Click, and persistent column widths with draggable resize handles (stored in `localStorage`).
- Tags render as clickable filter chips; each row also includes an implicit “Page” link column.
- Column filters appear beneath headers when enabled.
- Zebra stripes, hover highlights, keyboard focus rings, and responsive horizontal scrolling without external libraries.
- Run `mkdocs serve` and open `http://127.0.0.1:8000/overview/` (or click “Overview”) to watch the script replace each ```dataview``` block with the live, spreadsheet-style table—`assets/dataview.css` and `assets/dataview.js` are already injected via `extra_css`/`extra_javascript`.
- The runtime listens to both `DOMContentLoaded` and the Material-specific `DOMContentSwitch` (plus `document$.subscribe`) so tables re-render automatically during SPA-style navigation—no manual refresh required.

## Troubleshooting

- **Encoding errors**: Ensure `data/papers.csv` is UTF-8. LibreOffice and VS Code both export UTF-8 with headers by default.
- **Filename collisions**: Duplicate titles receive the same slug; edit the CSV to disambiguate or rename the generated Markdown files manually.
- **`#` in filenames**: The CSV converter preserves literal `#` but runtime links are URL-encoded (`%23`), so MkDocs routes continue to work.
- **Missing metadata in tables**: Re-run `uv run scripts/build_index.py` anytime you edit YAML front matter.
- **Aggregation placeholders**: `count()` currently surfaces a friendly “Not implemented yet” notice so you know where grouped dashboards will land.
- **Dataview block not rendering**: Confirm `mkdocs.yml` still loads `assets/dataview.css`/`assets/dataview.js` via `extra_css`/`extra_javascript`, and make sure `uv run scripts/build_index.py` was executed after adding notes so `papers.json` is up to date.

That’s it—add papers, re-run the scripts with `uv run …`, and keep writing `dataview` blocks just like you would in Obsidian.
