# Brief: areas of impact as tags, and the support link label

**For:** an agent working in this repository, in `app/`. Server side first:
itfti-server `docs/plans/2026-12-04-areas-of-impact-brief.md` adds
`GET /api/profiles?area=` and `GET /api/areas` on mcp.itfti.org. Start this
once that is merged, or build against its documented responses and say so.

## Why

Decided by Artem on 2026-12-04:

- **"Areas of work" becomes "areas of impact"**, used as tags that find
  similar profiles and projects. Free text, normalised. The record field stays
  `areas`.
- **The "support profile" link keeps its meaning, with plain labels.** It
  points at a page or `itf-manifest.json` saying what help someone is looking
  for. It is not renamed "impact profile", because the ItFtI profile itself is
  the impact profile. The field stays `supportProfile`.

## Work

1. **Wording.**
   - Every "Areas of work" in the UI, aria labels and draft error messages
     becomes "Areas of impact" (`main.js`, `project-form.js`, `views.js`,
     `project-view.js`, `draft.js`), and in the itfti.org home page's screenshot
     alt text (`src/pages/index.astro`).
   - The support link. Use how people actually ask for help, not file or
     "needs" jargon:
     - profile form label: "How people can support your work"; project form:
       "How people can support this project";
     - hint under both: "A link to where you say what help you're looking
       for: funding, people, equipment or advice. ItF can write this page for
       you.";
     - public link: "How to support my work" on profiles, "How to support this
       project" on projects (they now say "Read my support profile" and "Read
       the support profile");
     - errors: "The support link must start with https://" and similar, never
       "support profile", "support file" or "support needs".
     Use this wording as written.
2. **Keep the shared rule files identical.** itfti-server vendors
   `app/src/profile.js` and `app/src/draft.js` (its `src/rules/SOURCE.json`),
   and ttS#27 changed its copies first. Make the app's `profile.js` and
   `draft.js` match the server's `src/rules/profile.js` and `src/rules/draft.js`
   exactly for `normaliseArea`, `makeRecord`'s area handling and
   `applyProfileDraft`'s line handling, apart from the label wording below. Say
   in the PR which hunks still differ, so the server's `SOURCE.json` can be
   brought back in line.
3. **Normalise on save.** Copy the server's `normaliseArea` rule exactly
   (NFC, trim, collapse spaces, `toLowerCase()`, drop empty, de-duplicate,
   reject over 80 graphemes, up to 8) into one app module, used by the profile
   form, the project form and both draft imports. Add a test that runs the same
   cases as the server's tests. Show the normalised tags back before publishing,
   so nobody is surprised by lowercase.
4. **Suggestions.** In both forms, suggest tags already in use from
   `https://mcp.itfti.org/api/areas` (for example a `datalist` per entry, or
   chips under the field). Fetch once per editor visit. If it fails, the form
   works as now with no message.
5. **Tags as links.** On profile and project pages, each area links to
   `/area/<tag>` (the normalised tag, URL-encoded). Old records typed in mixed
   case link to their normalised form.
6. **Area page.** `/area/<tag>`: heading with the tag, then profiles from
   `/api/profiles?area=<tag>` (never send a blank tag: the server treats it as
   no filter and returns everyone), each linking to its profile page, with paging
   via `cursor`. Say that projects will appear here once they are indexed.
   Empty: "No published profiles use this area yet." Server down: say so and
   keep the page usable. Apply `suppressedDids` here too. This page keeps the
   strict CSP; it has no diagram.
7. **Screenshots** (from the old support-link item): refresh the two
   account-creation screenshots added in PR #61, since the sign-up help changed
   after them.

## Check

- `cd app && npm test && npm run build` pass; the browser suite passes.
- Browser tests (index mocked): tags link to `/area/...`; the area page lists
  matching profiles, pages, handles empty and server-down; suggestions appear
  and their failure is silent; a mixed-case old record links to the lowercase
  tag; new labels on both forms and both public pages; 390px and 1280px with
  no sideways scroll.
- Screenshots of a form with suggestions and of an area page, in the PR.

## Rules

- New branch from the latest `main`, open a PR, don't merge.
- Fictional data only; mock mcp.itfti.org in tests.
- Don't change record field names or lexicons.
- Plain, short sentences in UI text. No em dashes.
