# Scholarship Radar

A simple, fast list of **fully funded master's and PhD scholarships** for international students, with a focus on applicants from Iraq. The site is static, published on GitHub Pages, and its data is refreshed every 12 hours by a free crawler in GitHub Actions.

## How the data stays accurate

The list combines two layers:

1. **A hand-checked catalogue** (`data/manual-curation.json`). Each major programme has been checked against its official page and records:
   - `verifiedAt`: the date it was checked
   - `deadlineType`: `confirmed`, `estimated`, `varies` (by course or country) or `rolling`
   - `cycle`: the usual annual window (`{"opens": "MM-DD", "closes": "MM-DD"}`, or a list for multi-intake programmes)
   - `coverage`, `eligibility`, `iraqEligible` and a short summary
2. **A crawler** (`scripts/update-scholarships.js`). It reads every enabled source in `data/verified-source-registry.json` (see `docs/verified-sources.md`) and adds funded pages it finds, marked *auto-detected*. A page from a source that a curated entry already covers (its `sourceId`) is folded into that entry instead of being listed twice. A crawled deadline replaces a curated one only when the curated deadline is outdated and the crawler found a future, clearly labelled deadline.

The site and the crawler use the same rules, from `shared/scholarship-core.js`:

- **Status:** open, opening soon, rolling, closed or check dates.
- **Rolling forward:** when a round closes, the next round is estimated from its cycle and shown as an estimate (dashed outline and `~`) until official dates are published.
- **Geography:** country and region come from the source, then the country domain (for example `.edu.qa` gives Qatar), then whole-word matches in the text.
- **Funding:** coverage (tuition, stipend, travel, housing, insurance) decides whether an award counts as full or partial funding.

Statuses are recomputed in the browser every time the page loads, so they stay correct between crawls.

## Local setup

```bash
npm install
npm test             # unit tests for the shared rules, crawler parsing and merging
npm run rebuild-data # re-normalise data/scholarships.json without network access
npm run refresh      # full crawl (needs internet access to the sources), then validate
npm run dev          # http://localhost:4173
```

## Updating the catalogue

- **Add or correct a scholarship:** edit `data/manual-curation.json`, set `verifiedAt` to today, then run `npm run rebuild-data`.
- **Add a source:** add it to `data/verified-source-registry.json` with `crawlerEnabled: true`. To fold its crawled pages into a curated entry, give that entry the source's id as its `sourceId`.
- **Hide noisy pages:** use `excludeUrls` / `excludeDomains` in `data/manual-curation.json`.
- **Edit the "Keep searching" links:** these are the `directories` in `data/manual-curation.json`.

## Crawl settings

The workflow in `.github/workflows/refresh-and-deploy.yml` runs at 03:17 and 15:17 UTC (06:17 and 18:17 in Iraq). It runs the tests, crawls, validates the data, commits any changes and deploys `dist/` to GitHub Pages. Its budget is set with environment variables:

| Variable | Workflow value | Meaning |
| --- | --- | --- |
| `MAX_SCHOLARSHIP_PAGES` | 450 | Pages fetched per run |
| `MAX_CANDIDATE_URLS_PER_SOURCE` | 10 | Candidate pages kept per source |
| `CONCURRENT_CANDIDATE_FETCHES` | 16 | Parallel page fetches |
| `MIN_SCHOLARSHIP_SCORE` | 10 | Minimum relevance score for a crawled page |
| `MAX_UNIVERSITIES_PER_DIRECTORY` | 0 | University-directory rotation (0 turns it off) |

`REQUEST_TIMEOUT_MS`, `FETCH_ATTEMPTS` and `CONCURRENT_SOURCE_DISCOVERY` are also available.

## Project layout

- `index.html`, `styles.css`, `script.js`, `favicon.svg`: the site
- `shared/scholarship-core.js`: timeline, geography and coverage rules shared by the site and the crawler
- `scripts/update-scholarships.js`: the crawler (`--offline` re-normalises the existing data)
- `scripts/lib/catalogue.js`: cleans crawled items and merges them with the curated catalogue
- `scripts/source-enrichments.js`: fallback facts for sources without a curated entry
- `scripts/validate-data.js`, `scripts/build-site.js`: validation and the static build
- `tests/`: `node:test` suites

## Important

Automated extraction helps, but it is not perfect. Always confirm the deadline and eligibility on the official page before applying.
