# dbtCloud Changelog

## [Fix Duration Labels] - {PR_MERGE_DATE}

- Show Job Performance and Show Model Performance no longer show durations like "1m 60s" or "60s"; they read "2m 0s" and "1m 0s"

## [Catalog, Lineage, and AI Tools] - 2026-10-29

- Add commands to browse models, sources, and lineage via the dbt Cloud Discovery API
- Add commands to browse projects, jobs, and environments, trigger jobs, and view job performance
- Add status filtering and run details to Show Job Runs
- Add AI tools for searching models and sources, reading lineage, and managing jobs
- Add optional Custom Discovery API URL preference
- Add Europe and AU account-prefix endpoints for cell-based accounts
- AI tools search the production environment of every project when no environment is given
- Show Job Performance lists every active job by project and environment, with success rate, run counts, and a build-duration chart over 7, 14, or 30 days
- Add Show Model Performance: slowest models per environment, with each model's execution time and status across its recent runs
- Every view has a Go To section that moves up and down the dbt hierarchy (project, environment, job, run, model, source): for example from a job to its runs and performance or up to its environment and project, and from a model to its last run, last job, lineage, and performance. The dbt Cloud page for each is still available under Open in dbt Cloud
- Add keyboard shortcuts for every action, using one scheme: ⌘⌥ + letter to go to a view, ⌥⇧ + the same letter to open it in dbt Cloud, ⌘⇧ to copy
- Detail sidebars share one layout: coloured status, the project and environment by name, details, dates (relative and exact), IDs, and dbt Cloud links
- List rows show coloured status, environment and freshness tags, and dates with the exact time on hover
- Fix dbt Cloud links: project pages, project settings, run history (now the job page), and dbt Explorer details and lineage pages
- BigQuery console actions only appear for BigQuery environments, and Copy SELECT All Columns Query quotes the table for the warehouse in use
- Browse Models uses the production environment of each project (falling back to staging), matching the AI tools
- Browse Models, Browse Sources, and Explore Lineage keep the real API error on screen instead of reporting no deployment environments
- Run details show the project, environment, and job by name, and in-progress runs no longer show a finish time or empty artifacts
- Model performance lists each run's job by name; counts read "1 job" rather than "1 jobs"; long descriptions are shortened at a word boundary
- Lineage views show where each upstream source lives (database and schema), and the Explore Upstream menu is sorted
- New screenshots

## [Modernize + Specify Endpoint] - 2026-06-30

- Add `README.md`

## [Initial Version] - 2022-03-26
