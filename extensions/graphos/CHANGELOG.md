# Graph Tools for Apollo GraphOS Changelog

## [Explore Graphs and manage saved operations] - {PR_MERGE_DATE}

- Search Graphs is now Explore Graphs. Existing Quicklinks and links from Raycast AI still work.
- Create personal or shared operation collections, rename them, edit descriptions, and sync favorites with GraphOS Studio.
- Review changes before updating a saved operation, or duplicate, rename, or delete it from the collection.

## [GraphOS shortcuts, operation tools, and traffic comparisons] - 2026-12-23

- Follow links from Raycast AI answers to schema checks, launches, proposals, and published schema items.
- Create Quicklinks to a variant, its operations, or its schema checks.
- Import GraphQL from the clipboard, validate variables locally, and copy a cURL template.
- Save a new copy of an operation in a personal or shared GraphOS collection without running it or overwriting the original.
- Browse deprecated fields and check their usage.
- Compare operation and subgraph traffic with the previous reporting window in Raycast and Raycast AI.

## [Read-only tools for Raycast AI] - 2026-12-22

- Find variants, look up schema fields, and validate GraphQL documents without running them.
- Ask about schema checks, launches, proposals, and traffic using your existing GraphOS sign-in.
- Rename the extension to Graph Tools for Apollo GraphOS and clarify that it is a community project.

## [Favorites and clearer request results] - 2026-12-20

- Pin variants to Favorites at the top of Search Graphs.
- Review the destination before sending a request to a different scheme, host, or port. Variant headers stay behind unless you include them for that run.
- Read and copy available errors from failed checks and launches.
- See whether a response contains an HTTP error, GraphQL errors, or partial data. Requests time out after 30 seconds without a retry.

## [Schema, delivery, and insights] - 2026-12-20

- Filter graphs by organization. Press Enter on a variant to explore it in Raycast, or use ⌘ Enter on macOS or Ctrl Enter on Windows to open Studio.
- Browse published schemas, follow return types, and start a query or mutation from a root field.
- Review schema checks, launches, changes, and proposals. Compare schemas across variants.
- Inspect operation, client, subgraph, and field usage reports.
- Read variant and federation details and copy subgraph schemas.
- Validate operations locally, copy templates, and clear remembered placeholder values per variant.

## [Initial Version] - 2026-12-18

- Search across GraphOS organizations, open variants in Studio, and copy graph refs.
- Browse personal and shared operation collections.
- Run saved or new GraphQL queries and mutations with headers and placeholder values for each variant.
- Inspect GraphQL errors and copy the full response or open it in an editor.
