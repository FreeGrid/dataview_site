# Dataview Parser Samples

These fixtures document the intended AST emitted by the lightweight parser inside `docs/assets/dataview.js`. Use them as reference cases when extending the grammar.

```dataview
TABLE title AS "Title", year AS "Year", rating AS "★"
FROM "Literature"
WHERE year
SORT year DESC, rating DESC
```
<!-- EXPECTED:
{
  "columns": [
    {"type": "field", "field": "title", "label": "Title"},
    {"type": "field", "field": "year", "label": "Year"},
    {"type": "field", "field": "rating", "label": "★"}
  ],
  "from": "Literature",
  "where": {"type": "truthy", "field": "year"},
  "sort": [
    {"field": "year", "direction": "DESC"},
    {"field": "rating", "direction": "DESC"}
  ]
}
-->

```dataview
TABLE
  join(tags, ", ") AS "Tags",
  status AS "Status"
FROM "Literature/Subfolder"
WHERE includes(tags, "LLM")
SORT status ASC
```
<!-- EXPECTED:
{
  "columns": [
    {"type": "join", "field": "tags", "separator": ", ", "label": "Tags"},
    {"type": "field", "field": "status", "label": "Status"}
  ],
  "from": "Literature/Subfolder",
  "where": {"type": "includes", "field": "tags", "value": "LLM"},
  "sort": [
    {"field": "status", "direction": "ASC"}
  ]
}
-->

```dataview
TABLE status AS "Status", count() AS "Count"
FROM "Literature"
```
<!-- EXPECTED:
{
  "columns": [
    {"type": "field", "field": "status", "label": "Status"},
    {"type": "count", "label": "Count"}
  ],
  "from": "Literature",
  "hasAggregation": true
}
-->
