# Brief: project pages, slice 4 (import and publish in the app)

**For:** an agent working in this repository, in `app/`. **Design:**
[Project pages](https://github.com/zhiganov/impact-to-funding/blob/main/docs/project-pages-design.md)
in ItF. Read it first. Done so far:

- Slice 1, ItF#193: the record lexicons and the Mermaid generator.
- Slice 2, ttW#76: the read-only project page (`app/src/project-view.js`,
  `projects.js`, `theory-diagram.js`).
- Slice 3, ItF#194: the `itf.project-draft/0.1-local` file, its checker
  `tools/itfti-records/draft.mjs` and the guide
  `references/project-draft-handoff.md`.

## Goal

A signed-in person can create, edit and remove their own projects on
app.itfti.org, and import a theory of change from an ItF project draft, with a
preview before anything is published. No diagram editor.

## Work

1. **Sign-in permission.** Add `org.itfti.project` and
   `org.itfti.theoryOfChange` to `SCOPE` in `src/config.js`, next to
   `org.itfti.profile`. The client metadata picks it up.
   - People signed in already hold the old permission. Before any project
     write, check that the session's granted scope covers both collections
     (for example from the OAuth SDK's token info). If it doesn't, explain
     that projects need a new approval and offer to sign in again. Profile
     editing keeps working meanwhile.
   - On the sign-in screen, say in one line that the app asks to write
     profile, project and theory-of-change records, and that people signed in
     before will be asked to approve again.
2. **Routes and CSP.** Put the editor under `/projects/`:
   - `/projects/edit`: the signed-in person's projects, with "New project".
   - `/projects/edit/<rkey>`: one project, its theory-of-change versions, and
     import.
   The preview draws the diagram, so these paths need the same CSP as
   `/project/*`. Add a `[[headers]]` rule for `/projects/*` in
   `app/netlify.toml` with the `/project/*` value, placed the same way. Extend
   the boundary check in `main.js` (`isProjectPage`) so client-side navigation
   never crosses between the strict and relaxed policies. Test under
   production headers: no CSP violations on editor or project pages, and the
   home, profile and `/edit` pages still get `style-src 'self'`.
3. **Project form.** Fields: name, summary, areas, status (`active`,
   `paused`, `ended`), links, reports, support profile. Same limits and URL
   checks as the lexicon and `validateProjectRecord`. Contributors: enter
   handles or DIDs, resolve to DIDs, show the handles back, and say beside
   the field: "Only name people who agreed to be listed." Readings and
   `movedTo` are not in this slice.
4. **Draft import.** Paste or choose a file in
   `itf.project-draft/0.1-local` format, like the profile draft import
   (`src/draft.js`, `DRAFT_MAX_BYTES`). Apply the same rules as ItF's checker:
   - copy ItF's `tools/itfti-records/examples/maple-desk-draft.json` as a test
     fixture and name the source commit;
   - unknown wrapper fields, a wrong `format`, neither part present, and
     fields the record manages (`createdAt`, `updatedAt`, `movedTo`,
     `contributors`, `readings`; `project` in the theory) are refused;
   - each part passes the lexicon and the generator's graph checks;
   - a `projectUri` must point at a project in the signed-in person's own
     repo, or the import is refused with a plain message;
   - a `project` part fills the form; it is not published by importing.
   Import changes this tab only. Show problems plainly, one per line.
5. **Preview.** Before publishing, show the project and the theory of change
   exactly as the public page will, reusing the slice 2 view code: the text
   list first, then the diagram. Mark it clearly as a preview.
6. **Publish.**
   - New project: `createRecord` in `org.itfti.project` (key is a TID), with
     `createdAt`. Edit: `putRecord` with `swapRecord` set to the CID that was
     loaded, plus `updatedAt`. On `InvalidSwap`, reload rather than overwrite.
   - Theory of change: always a **new** `org.itfti.theoryOfChange` record, with
     `createdAt` and `project` set to the project's URI and current CID. A
     published theory is never edited in place: a change is a new version, and
     the old one stays under "Earlier versions".
   - New project with a theory: write the project first, then the theory using
     the returned URI and CID. If the second write fails, say the project was
     published without its theory and offer to retry the theory alone.
   - After publishing, link to the public page.
7. **Remove.**
   - One theory-of-change version: `deleteRecord` with `swapRecord`.
   - A project: confirm first, listing what goes. Delete the project record and,
     if the person ticks it, its `stated` theories in their repo whose
     `project.uri` matches. Say that readings in other people's accounts stay
     theirs.
8. **Privacy page.** In `/privacy`, add that project and theory-of-change
   records are public in the person's account, like the profile, and that
   naming a contributor publishes their DID on the project.

## Check

- `cd app && npm test && npm run build` pass.
- Browser tests (Playwright, PDS and OAuth mocked like the existing editor
  tests) covering: old scope asks to sign in again and makes no write; create a
  project; edit with `swapRecord` and an `InvalidSwap` reload; import the Maple
  Desk draft, preview, publish (project, then theory with the project's URI
  and CID); a second import makes a new version; a `projectUri` in another
  repo is refused; a failed theory write after a project write; delete one
  version; delete a project with and without its theories; 390px and 1280px
  with no sideways scroll.
- No CSP violations on `/projects/*` and `/project/*` under production
  headers; strict `style-src 'self'` everywhere else.
- Screenshots of the editor and the preview at both widths in the PR.

## Rules

- New branch from the latest `main`, open a PR, don't merge.
- Fictional records and mocked servers only. Write nothing to a real account.
- No change to profile publishing behaviour, beyond the wider scope.
- Plain, short sentences in UI text. No em dashes.

## Out of scope

Readings (the owner listing someone's inferred theory), contributor
confirmation (slice 5), the index and MCP tools (slice 6), moving a project
(slice 7), a diagram or list editor.
