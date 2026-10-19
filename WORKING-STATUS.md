# Working status and session handoff

Last updated: 19 October 2026.

Read this file first when resuming work in a new terminal or Codex session. Keep it updated when work starts, decisions change, or a task finishes. Record facts and outstanding checks; never put secrets, invitation links, or private founder notes here.

## Current work

We are developing the ELAB Fall 2026 batch website and partner access experience. Latest task: separate workshop hosting, pitching-event keynote speaking, and ecosystem hackathon partnerships in the Build with the batch section.

Latest recorded commit: `a7392b1` — Confirm Spherecast founding year as 2023.

Recent committed work includes sharing the workshop batch overview, adding partnership opportunities, refining scholarship/profile chips, and adding founder portraits. These are commit-history observations, not confirmation of a live deployment.

## Where to work

- `deployment/`: authenticated application, public Lead page, partner packages, admin interface, and tests. Read `deployment/README.md` for setup and access behavior.
- `deployment/lib/pages.js` and `deployment/private/batch.html`: shared page rendering and batch content.
- `scripts/export-preview.mjs`: generates read-only local previews from the application renderer.
- `local-preview/`: generated Lead, Midterm, Final, Partner, and Admin previews.
- `site/`, `scripts/build.py`, and `scripts/batch-view.json`: standalone batch page and its build inputs; check which output a requested change targets before editing.
- `.local-notes/founder-team-notes.md`: private local working memory, ignored by Git. Never commit or publish it.
- `.local-secrets/`: private setup information. Never copy its contents into this file or commit it.

## Existing unfinished changes

At handoff creation, these changes already existed and were left untouched:

- Modified `scripts/export-preview.mjs`: copies private portraits into local preview assets and rewrites founder image paths for local previews. Validation of this existing change was not performed in this session.
- Untracked: `EDITORIAL-CHECKLIST.md`, `README.md`, `REVIEW.md`, `local-preview/`, `scripts/batch-summary.json`, `scripts/batch-view.json`, `scripts/build.py`, `scripts/page.html`, and `scripts/preview.mjs`.

Run `git status --short` on resuming; this inventory will become stale as work continues. Do not discard or commit unrelated changes automatically.

## Decisions and outstanding questions

- The application documentation describes a public Lead page and authenticated Midterm/Final partner packages, with email-code access and restricted administration.
- Private profiles and package details must remain behind the appropriate server-side access checks.
- Earlier root-level notes describe an older anonymous-card scope and deployment state. They contain conflicting counts and historical statements; do not treat them as current deployment evidence.
- The 14 October notes report 38 founders and 24 directions, with stage counts adding to 23. Reconcile this discrepancy with current data and the user before changing those figures.
- Current production URL, deployment status, repository visibility, and live access flows were not verified in this session.

## Useful commands

Run from the repository root unless indicated:

```sh
git status --short
git log -5 --oneline
node scripts/export-preview.mjs
```

Run application tests from `deployment/`:

```sh
npm test
```

Regenerate previews after changing page rendering, profiles, or styles. Run the checks appropriate to each change and record their results below.

## Latest session

- 19 October 2026: User updated batch structure to 13 teams and 7 solos and reported Michael’s departure. Removed his selected profile (founder-26) and identifiable pooled credentials; awaiting clarification whether the 39-founder total already excludes him.

- 19 October 2026: User confirmed 39 founders, superseding earlier 38-founder totals. Updated the shared count, Meet the 39 founders invitation, partner denominator, and local summary input. No additional founder profile or vertical allocation was supplied.

- 19 October 2026: Ordered shared past-startup cards by founding year, newest first: Invertix (2026), Tenmin (2025), Tau Robotics (2024), Spherecast (2023), Explaino (2022).

- 19 October 2026: Workshop hosting is currently unavailable. Kept the card visible but replaced its enquiry link with a muted, non-interactive Currently unavailable label. Speaker and hackathon enquiries remain active.

- 19 October 2026: Renamed the First Look statistics heading and navigation label to At a glance.

- 19 October 2026: User specified the exact First Look title: First Look E-Lab Fall Batch '26. Applied to the page title and both page/access headings.

- 19 October 2026: Renamed the /workshop page and password gate to First Look. Added the shared past-startup cards (Invertix, Spherecast, Tenmin, Tau Robotics, Explaino) below the vertical overview, plus a navigation link. Existing URL and password access remain in place.

- 19 October 2026: User confirmed Explaino was founded in 2022. Added the founding-year label, regenerated previews, and prepared the correction for origin/main.

- 19 October 2026: User authorized pushing the collaboration split, Explaino correction, and this handoff file to origin/main. Existing unrelated local files and the earlier preview-export script change are excluded from this commit.

- 19 October 2026: Split collaboration options into three cards with separate email enquiries. Keynotes can be at Midterm or Final Pitch and do not include a jury seat. Hackathons welcome the wider ecosystem beyond E-Lab founders. Desktop cards use three columns with aligned buttons and stack on smaller screens. Previews regenerated; all four application tests passed. Not deployed.

- 19 October 2026: Created this handoff at the user's request. Inspected repository status, recent commits, and existing documentation. Created the tracker, then corrected the alumni company name from Explainio to Explaino in the renderer and standalone copies at the user’s request. Local previews regenerated; no deployment performed.

## Next-session prompt

“Read WORKING-STATUS.md and inspect the current Git diff before continuing. Preserve existing work, update this tracker as you go, and ask what to tackle next if no active task is recorded.”
