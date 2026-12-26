# SheetPeek

Inspect local CSV, TSV, JSONL/NDJSON, and Parquet files directly inside Raycast without loading huge files into memory.

## Features

- **Bounded local streaming**: Reads only the first 256 KB for schema inference and sample rows, with a byte-budgeted line scan so 500 MB+ files stay fast.
- **Multi-format parsing**:
  - CSV (RFC 4180 quoted fields, escaped quotes, auto-detected `,`, `;`, or `\t` delimiters)
  - TSV
  - JSONL / NDJSON
  - Parquet (`PAR1` magic validation and pure TypeScript Thrift footer parsing for column names, types, and exact row counts)
- **Schema inference**: Detects `int`, `float`, `bool`, `date`, `uuid`, `email`, and `string` columns along with null counts and sample values.
- **Quick exports**: Copy a Markdown schema table, a Markdown preview of the first 10 rows, a SQL `CREATE TABLE` statement, or a JSON Schema document.
- **Optional desktop handoff**: Open any inspected file in `SheetPeek.app` if installed locally.

## Commands

- **Inspect Local Table**: Lists Finder-selected tabular files first, followed by recent files from `~/Downloads`, `~/Desktop`, `~/Documents`, and an optional custom directory preference.
- **Inspect Selected Table in Finder**: Opens the currently selected tabular file in Finder directly in a full detail view.

## Privacy

All file reads and parsing run locally on your Mac. No file contents or metadata leave your machine.
