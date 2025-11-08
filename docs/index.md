# Paper Dataview Starter

Welcome! This starter turns a folder of Markdown literature notes into an interactive, Dataview-inspired dashboard powered by MkDocs + Material.

- Add or sync papers via `data/papers.csv` ➜ `uv run scripts/csv_to_md.py`.
- Rebuild the metadata index with `uv run scripts/build_index.py`.
- Drop a \`\`\`dataview\`\`\` code block (see `docs/overview.md`) to render a sortable, filterable table.

Because everything is static, you can host the resulting site on GitHub Pages or any static host once `mkdocs build` completes.
