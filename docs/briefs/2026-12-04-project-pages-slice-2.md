# Brief: project pages, slice 2 (read-only page in the app)

**For:** an agent working in this repository, in `app/`. **Design:**
[Project pages](https://github.com/zhiganov/impact-to-funding/blob/main/docs/project-pages-design.md)
in ItF. Read it first. Slice 1 (the records and generator) merged as
[ItF#193](https://github.com/zhiganov/impact-to-funding/pull/193), commit
`c8cee8f`.

## Goal

app.itfti.org can show a published project and its theory of change, read
straight from the owner's PDS. No sign-in, no writing, no OAuth scope change.

## Work

1. **Records.** Copy these lexicons from ItF `tools/itfti-records/lexicons/` at
   `c8cee8f` into `app/lexicons/`, unchanged: `org.itfti.project`,
   `org.itfti.theoryOfChange`, `org.itfti.defs` (for `reportLink`) and
   `com.atproto.repo.strongRef`. Add a header note or README line naming the
   source commit. Validate fetched records with them, as the app does for
   profiles. A record that fails validation shows "This project record can't
   be shown", not a crash.
2. **Generator.** Copy `tools/itfti-records/toc-mermaid.mjs` (`tocToMermaid`,
   `tocToText`) and the fixture `tests/fixtures/maple-desk.mmd` from the same
   commit. Add a test that the copy still produces the fixture exactly, so
   drift shows up.
3. **Routes.**
   - `/project/<handle or DID>/<rkey>`: the project page.
   - `/project/<handle or DID>/<rkey>/toc/<rkey>`: one earlier theory of change.
   - Resolve handles and DIDs the way profile pages do. Apply `suppressedDids`
     (`src/moderation.js`) to projects too.
4. **Project page shows:**
   - name, summary, areas, status, links, reports and support profile;
   - contributors as "Named by the project", with handles. Confirmation from
     contribution records is slice 5; don't claim it here;
   - if `movedTo` is set, a notice linking to the new record, and nothing else;
   - the theory of change: the latest `stated` record in the same repo whose
     `project.uri` equals this project's URI. Match by URI only: the `project`
     CID goes stale whenever the project record is edited;
   - "Earlier versions": the other matching `stated` records, newest first,
     by date, each linking to its own route;
   - readings: each `readings` strong reference, fetched from its author's
     repo and shown as "A reading by @handle". Show it only if it is
     `view: inferred` and its `project.uri` matches. If it can't be fetched
     (deleted), show "A reading by @handle (withdrawn by its author)".
5. **Profile pages** list the projects their account holds
   (`com.atproto.repo.listRecords`, collection `org.itfti.project`), linking
   each. Skip moved ones.
6. **Theory of change rendering:**
   - Render the `tocToText` list first. It is the content; the diagram is a
     view of it. Show the `uncertainty` text and the support-label note
     ("judgements with reasons, not measurements").
   - Then load Mermaid with a dynamic `import()`, so it is a separate chunk
     fetched only on pages with a theory of change. Add `mermaid` as an exact
     dependency, `12.4.1`.
   - `initialize({ startOnLoad: false, securityLevel: 'strict' })`. Keep the
     default HTML labels: with `htmlLabels: false`, escaped codes show
     literally (see the generator's README).
   - Direction `LR` above 720px wide, `TD` below. The diagram sits in its own
     scrolling box; the page never scrolls sideways.
   - If Mermaid fails to load or render, keep the text and show one line saying
     the diagram couldn't be drawn.
7. **CSP, the hard part.** The app's CSP (`app/netlify.toml`) has
   `style-src 'self'`. Mermaid puts a `<style>` element and some `style`
   attributes inside its SVG, which that policy blocks, so the diagram will
   likely render unstyled or broken in production while working in dev.
   - Test with the production headers applied (Playwright can serve them, or
     use `netlify dev`), and read the browser console for CSP violations.
   - Try first to keep the CSP as it is: for example, move Mermaid's CSS into a
     constructable stylesheet (`new CSSStyleSheet()`, `adoptedStyleSheets`) and
     strip the inline `<style>`, then check what still breaks.
   - If that can't work, the fallback is `style-src 'self' 'unsafe-inline'` on
     `/project/*` paths only, in `netlify.toml`. Never touch `script-src`.
   - Report which route you took and why in the PR.
8. **Bundle size.** Report the size of the Mermaid chunk, and confirm that the
   home page and profile pages don't load it.

## Check

- `cd app && npm test && npm run build` pass.
- Browser tests (Playwright, routes mocked like the existing profile tests),
  covering: a project with a theory of change, at 390px and 1280px with no
  sideways scroll; the text list present before the diagram; Mermaid failing
  to load; an invalid record; a moved project; two earlier versions; a
  withdrawn reading; a reading whose `project.uri` doesn't match (not shown); a
  suppressed DID; a profile listing its projects.
- No CSP violations in the console on a project page, under production
  headers.
- One screenshot of the Maple Desk page at each width, attached to the PR.

## Rules

- New branch from the latest `main`, open a PR, don't merge.
- Fictional records only. Read nothing from, and write nothing to, a real
  account.
- No change to sign-in, OAuth scope or any write path.
- Plain, short sentences in UI text. No em dashes.

## Out of scope

Writing projects (slice 4), contributor confirmation (slice 5), the index and
MCP (slice 6).

## Review fixes (2026-12-04, for PR #76)

Push these to the same branch, `feat/read-only-project-pages`.

1. **An edited reading shows as withdrawn.** `readingView` calls
   `readTheory(did, key, reference.cid)`. When the author edits a reading, its
   CID changes, and `getRecord` with the old CID answers `RecordNotFound`. The
   page then says "withdrawn by its author", which is false. Fix:
   - read the reading without a CID;
   - missing: "A reading by @handle (withdrawn by its author)", as now;
   - CID equals the strong reference's CID: show it, as now;
   - CID differs: show "A reading by @handle (changed by its author since the
     project listed it)" and no content. The owner chose one version; a later
     edit must not appear on their page unasked. To check the CID, have
     `readProjectRecord` return it alongside the record.
   - Add a browser test for the changed case.
2. **The theory-of-change route mislabels the current version.** Opening
   `/project/<actor>/<rkey>/toc/<key>` for the latest version shows the heading
   "Earlier theory of change". Use "Theory of change" and show the record's
   date under the title, for any version.

Then rerun `cd app && npm test && npm run build` and the browser suite, and
list the fixes in a PR comment.
