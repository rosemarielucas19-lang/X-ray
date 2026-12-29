# AfterQuery X-Ray Professional Finder

A standalone Chrome extension (Manifest V3) that:

- generates Google X-ray queries (`site:linkedin.com/in/ "Full Name" "Country"`) for every person in a list, locally, with no paid search API;
- lets you open each query in a normal Chrome tab, copy the query, and save the public LinkedIn profile links you choose (right-click or paste);
- validates, normalizes and de-duplicates profiles, and attaches snippets and selected text as evidence;
- compares each captured profile with every imported AfterQuery job, using a rule-based matcher by default and optional Ollama, Claude or OpenAI analyzers;
- exports matches as CSV, Excel, or appends them to Google Sheets (six columns).

It does not use SerpAPI, SearchAPI, DataForSEO, paid Google search, LinkedIn Premium, or LinkedIn's internal search. It does not run searches on your behalf or page through Google results.

Installation and daily use: [docs/INSTALL.md](docs/INSTALL.md).

## Stack

TypeScript, React 18, Vite, Tailwind CSS, Chrome service worker, `chrome.storage`, IndexedDB via Dexie, Papa Parse, SheetJS (`@e965/xlsx`, a maintained fork of the SheetJS community edition), Zod, Google Sheets API v4 with OAuth 2.0 via `chrome.identity`, Vitest, ESLint, Prettier.

## Commands

```bash
npm install
npm test          # Vitest, 33 tests
npm run build     # tsc --noEmit, then vite build into dist/
npm run lint      # ESLint
npm run format    # Prettier
```

## Layout

```
public/manifest.json            MV3 manifest (copied into dist/)
sidepanel.html, src/sidepanel/  React side panel: Search, People, Jobs, Results, Settings
src/background/service-worker.ts  Context menus: Save LinkedIn Profile, Save selected text
src/core/                       IndexedDB schema (Dexie), repository, capture pipeline
src/shared/                     Pure logic: LinkedIn parsing, queries, importers,
                                qualification rules, analyzers, export, Sheets API
src/extension/                  chrome.* wrappers: storage, tabs, identity, settings
tests/                          Vitest suites
```

## Design notes

- **Duplicate prevention.** People are keyed by User ID. Profiles are keyed by `User ID::slug`. Profile/job pairs are keyed by `User ID::slug::Job ID`, and that key is the primary key of both the evaluation and the match tables. Re-analysis reuses pairs whose evidence and job text are unchanged, so no duplicate rows and no repeated AI calls. Google Sheets exports track `sheetsExportedAt` per match.
- **Matching.** A requirement is a degree, certification, skill, field of study or "N+ years" figure stated in the job description. A profile matches a requirement when its captured text evidences it. Score = matched / required. A pair is a match when at least one requirement is met and the score reaches the threshold (default 50%).
- **Evidence scope.** Snippets saved with a URL belong to that profile. Text saved without a URL applies to all of that person's profiles.
- **Export columns.** `Full Name, User ID, LinkedIn URL, Job ID, Job Title, Match Score`. These were chosen here, since the brief asked for six columns without naming them. Change `EXPORT_COLUMNS` in `src/shared/export.ts` to alter them.
- **Location check.** Every captured result is checked for a location. A result that names a country other than the United States is rejected and not saved. A result with no location is saved and marked `unknown` for review. Both the words "United States" and US state names count as US. Implemented in `src/shared/location.ts`.
- **Name check.** A Google result is kept only if its text or LinkedIn address contains the person's first and last name. Each part counts in full or as an initial (for example "M. Robertson" for Marcus Robertson). Accents, case and punctuation are ignored. Results for someone else are rejected and counted in the summary. Bare links you paste or right-click are not checked, since you chose them. Implemented in `src/shared/name-match.ts`.
- **Career check.** A result is kept only if its text shows a professional role, employer or experience (a job title, "at <company>", or "Experience"). Results with none of these are rejected and counted in the summary. Bare links you paste or right-click are not checked. Implemented in `src/shared/career-match.ts`. Job matching also requires the profile's career text to share at least one meaningful word with the job title or description (the person's own name is ignored). A profile with no career text, or an unrelated one, is not matched to that job. Implemented in `src/shared/career-match.ts` and `src/core/repository.ts`.
- **Age and country.** Country is used in the query. Age is stored but not used in matching.
- **Page collection.** The side panel's "Collect LinkedIn Results From This Page" button reads the organic LinkedIn profile results on the Google search page in the active tab, once per click. Authorization for this was confirmed by the project owner. It does not page through results or visit other pages.
- **Authorized automated search.** Not implemented. The provider boundary is the `QualificationAnalyzer` interface for analysis; a search-provider adapter would be a separate module alongside `src/core/`.
