# RelayDesk

RelayDesk is a fictional equipment repair workshop web app. Intake coordinators and technicians can document symptoms, estimate labor and parts, record customer approval, follow repair stages, verify quality evidence, and record returns. This is a browser-local demonstration with no established real users.

## Run

Use Node.js 24 or later and npm:

```sh
npm ci
npm run dev
```

Open the printed localhost URL. `npm run build` produces `dist/`; `npm run preview` serves it locally. No credentials, environment variables, external APIs, or account creation are required.

## Main flows

The **Service desk** starts with five fictional jobs at different stages. Create an intake for unused equipment; enter a symptom and diagnosis; request approval; record approval within the customer limit; receive parts; begin repair; complete the quality checklist and evidence; then record return handover. Every stage change requires a note. Concluded jobs are read only. Changes to approved estimate inputs require returning to Awaiting approval. No actual approvals are obtained from customers, payments processed, or safety certifications issued.

**Equipment** holds fictional assets and serials. **Diagnostics** records append-only equipment observations. **Bench plans** coordinates supporting work plans, separate from customer repair jobs. **Loaner fleet** tracks temporary equipment handovers, dispatch, and return. **Environment** records manually entered bench-area readings. **Tasks**, **Team**, **Activity**, **Reports**, and **Settings** support planning, assignment, review, and whole-workspace JSON backup and restore.

**Operations** offers 28 supporting registers with typed forms, list/board/calendar/insight views, search, saved views, CSV import/export, archive/restore, workflow review, and revision history. These registers record planning evidence; they do not automatically execute purchases, shipments, installations, or equipment changes.

## Data and limitations

All seeded people, companies, equipment, serial numbers, and evidence are made up. Data stays in this browser's local storage under `relaydesk.workspace.v1`. Back up from Settings before changing devices or clearing browser storage. There is no server, authentication, shared multi-user storage, messaging, or sensor connection. Customer repair jobs and supporting bench/loaner plans are separate records and do not automatically synchronize equipment availability.

## Authorship and reuse

This app was created with substantial AI assistance. It adapts substantial application infrastructure and declarative register definitions from the Afterlight project in the same workspace. The new repair engine, service-desk interface, estimate calculations, approval and release rules, workshop fixtures, and visual styling distinguish RelayDesk, but it is not an independently written greenfield codebase. Several internal schema and resource identifiers remain from that shared foundation to preserve tested relationships. Do not describe it as 25,000 newly written or wholly unique lines. Declare actual ownership, human contributions, reuse, and AI assistance accurately when sharing it. No study ownership declaration or license acceptance is made by this repository.

## Verification and counting

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run verify
npm run audit:submission
npm run package:submission
```

The application has exactly **25,000 code lines** under the committed cloc 2.13 counting scope, recorded with per-file SHA-256 hashes in `docs/CODE_COUNT.json`. This counts executable TypeScript/TSX, CSS, and HTML, including declarative form/workflow/validation/view definitions that the app consumes. It includes adapted shared code. It excludes blank lines, comments, fixtures, tests, environment type declarations, configuration, tooling, documentation, lockfiles, dependencies, Git metadata, and build output. Line counts depend on formatting and the counter's scope; another counter may report a different number. No blank/comment padding is counted.

`npm run verify` runs checks and validates the source-bound count receipt. After application edits, install cloc or pass an official cloc executable using `python3 scripts/submission.py --verify --cloc /absolute/path/cloc.pl` to recount. The external counter is not bundled into app code. Check receipts become stale when source, tests, configuration, or verification tooling changes.

## Submission ZIP

After verification, commit the repository, then run `npm run package:submission`. The resulting `submission/RelayDesk-UPLOAD-WITH-GIT.zip` contains the project and its actual `.git` directory, including history. It excludes dependencies, build output, environment files, and archives. The packager checks Git integrity, file/expanded/compressed size limits, fixture proportion, and supported credential/email patterns in files and Git objects. Pattern scanning is a technical check rather than proof that every possible secret or identifying detail is absent; inspect new content before sharing.

Use this prepared archive rather than GitHub's **Download ZIP**, which omits `.git`. The technical checks do not establish study novelty, ownership, acceptance, or payment eligibility.
