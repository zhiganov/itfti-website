# Funder pages and funding records: design

**Date:** 2026-12-11. **Status:** slice 1 (the record) is drafted in `tools/itfti-records`; the rest is design only. Covers ItF#211 (funder pages
linked to the projects they supported) and the record shape for ItF#199 (a
project's history of grant applications). All examples are fictional.

A funder page at app.itfti.org shows a funder and the projects that say it
supported them. A project page shows who funded it. Both come from one new
record, written by the project.

## Decisions

Settled by Artem on 2026-12-11:

1. **No funder record.** Nobody publishes a page on a funder's behalf. The
   page is built from the funder's website, the projects that name it, and
   its funder file if it publishes one. A funder's own record can come later.
2. **The project states it.** The account that holds the project publishes
   who funded it, with an optional link to public evidence. The page shows
   this as the project's statement. "Confirmed" comes later (see below).
3. **A separate record, shared with ItF#199.** One record per application or
   award, pointing at the project and the funder. It has an outcome, so the
   same record holds ItF#199's history. A funder page shows awarded entries
   only.
4. **The first real example** is published by the account that holds that
   project, as its own statement. ItFtI doesn't write it for them.

## The record: `org.itfti.funding`

Key `tid`, in the account that holds the project. One record per
application or award.

| Field | Required | Notes |
|---|---|---|
| `project` | yes | The `at://` URI of the `org.itfti.project` record. Matched by URI, so editing the project doesn't break the link. |
| `funder` | yes | `{name, website, orgId?, funderFile?}`, below. |
| `outcome` | yes | Open values: `awarded`, `rejected`, `pending`, `withdrawn`. |
| `programme` | no | The programme or call, up to 120 graphemes. |
| `year` | no | The year of the decision, or of the application if there's no decision yet. |
| `kind` | no | Open values: `grant`, `in-kind`, `prize`, `contract`. |
| `amount` | no | `{value, currency}`: a whole number and an ISO 4217 code. |
| `evidence` | no | A link to public evidence: the funder's announcement, grants database entry or the decision letter the project chose to publish. |
| `createdAt` | yes | |
| `updatedAt` | no | |

`funder`:

| Field | Required | Notes |
|---|---|---|
| `name` | yes | As the project writes it, up to 120 graphemes. |
| `website` | yes | The funder's own site. Its host, lowercased and without `www.`, is the funder's key: entries with the same host belong to the same funder page. |
| `orgId` | no | An organisation identifier, such as a 360Giving one (`GB-CHC-…`). Used for confirmation later. |
| `funderFile` | no | The URL of the funder's published funder file, if the project knows it. |

### Who can say what

- A funding record shows on a project page only if it is in **the same
  account as the project**. Anyone can write a record that names any
  project; only the holder's counts.
- On an unclaimed project page, the entry is the page holder's statement,
  not the project's. The page says so, as it does for contributors.
- Each entry is published or removed on its own, without editing the
  project record.

### Privacy

ATProto records are public. "Keeping an entry private" means not
publishing it.

- Only `project`, `funder` and `outcome` are required. Amount, year,
  programme and evidence are each optional.
- The app's form starts with `awarded`. Choosing `rejected`, `pending` or
  `withdrawn` says plainly that the entry will be public.
- A funder page never shows anything but `awarded` entries.

## Project page

A **Funding** section, after the project's links and reports:

- Awarded entries, newest first: funder name (linked to its funder page),
  programme, year, and amount if given, plus the evidence link.
- A hint under the heading: "Stated by the project" (or "Stated by the
  account that made this page" when unclaimed).
- Other outcomes, if the holder published any, in a separate list, "Other
  applications" (ItF#199).

## Funder page

At `/funder/<host>`, for example `/funder/riverside-trust.example`.

- The name: from the funder file if there is one, otherwise the name in the
  newest entry.
- A link to the funder's website.
- If the funder publishes a funder file: what it funds and its open calls.
- **Projects that say this funder supported them:** each project's name,
  linked to its page, with programme, year and the evidence link. Leaves out
  moved projects and suppressed accounts, like everywhere else.
- A notice at the top: "ItFtI built this page from what projects say. The
  funder didn't write it."

Read-only. No ranking, no totals, no scores.

### What it needs from itfti-server

A funder page has to find funding records across all accounts, so it needs
an index (itfti-server#43), like the project index planned in itfti-server#28:

- Index `org.itfti.funding` records with `outcome: awarded`, keyed by the
  funder's host.
- Include accounts that have no ItFtI profile.
- Drop an entry whose project is gone, moved, or in a different account.

The project page's Funding section doesn't need this: it reads the holder's
own records, as it does for theories of change.

## Confirmed, later

An entry shows as **confirmed** only when a source the funder controls
lists the project:

- the funder's own funder file names the project, or
- published grants data with the funder's `orgId`, such as 360Giving,
  lists a grant to the project or its organisation.

Matching grants data to projects is fuzzy, so this waits until there are
real entries to try it on.

## Example

Tidepool Notes (fictional) is held by its maintainer's account. It won a
grant from the Riverside Trust (fictional) in 2025:

```json
{
  "$type": "org.itfti.funding",
  "project": "at://did:plc:example/org.itfti.project/3kexample",
  "funder": { "name": "Riverside Trust", "website": "https://riverside-trust.example" },
  "outcome": "awarded",
  "programme": "Open Tools Fund",
  "year": 2025,
  "kind": "grant",
  "evidence": "https://riverside-trust.example/grants/tidepool-notes",
  "createdAt": "2026-01-15T10:00:00.000Z"
}
```

Tidepool Notes' page lists the grant under Funding. The page at
`/funder/riverside-trust.example` lists Tidepool Notes.

## Slices

1. **Record:** `org.itfti.funding` in `tools/itfti-records`, with
   validation and examples.
2. **Project page and editor:** the Funding section, and entries in the
   project form and draft import (itfti-website).
3. **Index and funder page:** the server index above, then `/funder/<host>`
   in the app.
4. **MCP tools:** publish and remove entries, with the same approval rules
   as projects.
5. **Confirmation:** funder files and grants data.

## Not in scope

Ranking funders, scoring grants, totals per funder, or any claim that
funding verifies impact.

## Related

ItF#199 (grant history), ItF#198, ItF#200 and ItF#210 (unclaimed pages),
[Project pages](project-pages-design.md), itfti-server#28 (project index).
