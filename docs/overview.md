# Overview

Use these Dataview-style blocks as living dashboards. The runtime script parses each block and renders a spreadsheet-like view sourced from `docs/Literature/*.md`.

## Master Overview

```dataview
TABLE
  year AS "Year",
  title AS "Title",
  author AS "Authors",
  journal AS "Journal",
  status AS "Status",
  rating AS "Rating",
  join(tags, ", ") AS "Tags"
FROM "Literature"
WHERE year
SORT year DESC, rating DESC
```

## LLM Focus

```dataview
TABLE title AS "Title", year AS "Year", rating AS "★"
FROM "Literature"
WHERE includes(tags, "LLM")
SORT rating DESC, year DESC
```

## Status Dashboard

```dataview
TABLE status AS "Status", count() AS "Count"
FROM "Literature"
SORT status ASC
```

> Aggregations such as `count()` are planned; for now the runtime surfaces a friendly notice instead of a full table so you can track upcoming features.
