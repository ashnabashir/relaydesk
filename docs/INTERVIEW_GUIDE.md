# RelayDesk walkthrough

Describe this as a fictional demonstration built with substantial AI assistance and shared infrastructure adapted from Afterlight. Do not claim real customers, production use, a development history that did not happen, or solely handwritten authorship.

The primary users would be intake coordinators, repair technicians, and workshop supervisors. The app organizes evidence and handoffs around a repair; it does not perform repairs or certify safety.

1. Open Service desk and explain open, awaiting-approval, ready, and overdue metrics.
2. Create an intake for one of the three equipment items without an open job. Use a fictional customer alias and describe a symptom.
3. Add a diagnosis, labor estimate, any parts, and an approval limit. Prices use rounded cents; the UI follows the workspace currency.
4. Move to Diagnosis and Awaiting approval with notes. Show how an estimate above the approval limit prevents approval. Increase the limit only as a demo of recording hypothetical consent, not as a claim of real customer approval.
5. Receive parts before starting repair. Approved estimate changes require a new approval cycle.
6. Try moving from Quality check to Ready with an incomplete checklist. Explain the blocked release, then record quality evidence and handover evidence for the simulated return.
7. Reload to demonstrate browser persistence. Export a JSON backup in Settings and explain why backups matter for browser-local storage.
8. Show an Operations register, its structured fields, review states, CSV validation, previous revisions, and alternate views.

Architecture: React and TypeScript front end, Vite production build, localStorage persistence, immutable validated workspace transactions. Repair rules live in `src/repair.ts`; the service desk is `src/ServiceDesk.tsx`; supporting register commands, validation, search, CSV, and revisions are under `src/operations/`.

The 25,000-line count includes reused/adapted infrastructure and executable declarative definitions. Fixtures, tests, dependencies, generated outputs, and documents are outside that count. This app should not be presented as 25,000 wholly new lines or evidence of a person's past work experience.
