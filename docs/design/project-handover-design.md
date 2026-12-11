# Handing a project page to another account: design

**Date:** 2026-12-11. **Status:** design only. Covers ItF#217. Choices settled
by Artem on 2026-12-11. All examples are fictional, except the first real
case named at the end.

One account gives a project page to one other account, which becomes its
owner. The old page stays, marked as moved, so old links keep working and
say where the page went. Sharing a page between several editors is ItF#203;
moving to a shared place will be the same write with a different target.

## Decisions

1. **The holder offers first.** A handover starts only when the account that
   holds the page names the account it offers the page to. The new owner
   then publishes its own page from the offered one. The holder confirms by
   marking the old page moved. A handover can never complete from the new
   owner's side alone: the holder's offer starts it and the holder's write
   ends it.
2. **What carries over.** Project fields and contributors are copied. For
   each theory of change, the new owner chooses: adopt it as their own
   stated theory (a new record), list it under Readings, or drop it.
   Funding entries come across as drafts to review and publish again.
   Earlier theory versions stay with the old page.
3. **Where.** The app and the MCP, shipped together, and the project-draft
   handoff guide.
4. **First real case:** Nagasaki Living Lab, held by `citizen-infra.org`,
   handed to one of its organisers' accounts once the flow ships.

## Record changes: two optional fields on `org.itfti.project`

| Field | Set by | Meaning |
|---|---|---|
| `offeredTo` | The holder, on the old record | The DID of the account the holder offers the page to. Cleared when the page moves, or when the holder withdraws the offer. |
| `movedFrom` | The new owner, on the new record | The `at://` URI of the record this page was started from. |

`movedTo` already exists: the holder sets it on the old record to the new
record's URI.

A move is valid only when all three agree: the old record's `offeredTo` is
the new record's account, the new record's `movedFrom` is the old record's
URI, and the old record's `movedTo` is the new record's URI. The app and the
MCP check this before writing `movedTo`, and readers can check it after.
`offeredTo` is public, like the rest of the record: an offer is an
invitation, not a secret.

## The three steps

### 1. The holder offers the page

In the project editor, **Hand this page over**: the holder enters the new
owner's handle. The app resolves it to a DID, shows the account, and on
approval writes `offeredTo`. The holder can withdraw the offer the same way
until the page has moved.

MCP: `project_offer` with the project key, its current CID and the account
(or `null` to withdraw), using the same approval rules as other project
writes.

### 2. The new owner starts their page from it

The new owner sees the offer (itfti-website#99's viewer-aware pattern: "This
page is offered to you. Start your own page from it.") and opens a new
project in the editor, prefilled:

- **Project fields and contributors** copied. `movedFrom` is set to the
  old URI. The new holder says whether it runs the project: a page usually
  moves to the project's own account and stops being unclaimed, but it can
  also move between two accounts that don't run it (added 2026-12-11, after
  OdvaŽ moved from zhgnv.com to citizen-infra.org). Then it stays unclaimed.
- **Each theory of change** on the old page, with three choices:
  - **Adopt as ours:** a new `stated` theory record pointing at the new
    project. Its text is the same; its author is now the project.
  - **List as a reading:** the old record stays in the holder's account and
    the new project lists it under `readings` (an exact version, by URI and
    CID).
  - **Leave it out.**

  Only an outside reading (`inferred`) can be listed as a reading, because
  readings are other people's views of the project. A theory the old page
  stated as the project's own can be adopted or left out. If the new page
  stays unclaimed, "adopt" carries the theory over as the new holder's
  assessment (`inferred`), and listing it as a reading isn't offered,
  because unclaimed pages don't show readings.
- **Funding entries** as staged drafts under Funding, each reviewed and
  published on its own, as in the editor today.

The page is published like any new project, after the usual preview and
approval. It reads as the new owner's page from the start.

MCP: `project_publish` with a draft whose `project` carries `movedFrom`
(checked against an offer to the signed-in account) and `readings` for
theories listed as readings. Adopted theories go in as
`theoryOfChange`; funding as the draft's `funding` list.

### 3. The holder confirms

The holder's editor looks for the new page: it lists the projects of the
`offeredTo` account (a public read) and finds one whose `movedFrom` is the
old URI. It shows that page and asks the holder to approve **Mark this
page moved**. On approval it writes `movedTo` and clears `offeredTo`.

MCP: `project_move` with the project key, its current CID and the new
project's URI. It checks the three-way agreement above.

## After the move

- **The old page** shows only "This project moved" and a link, as it does
  today. The holder notice and outside reading are no longer shown there.
- **The new page's** "About this record" says it was started from a page by
  the previous holder, with a link.
- **The old page's funding** stays in the holder's account but no longer
  shows anywhere: the project index leaves out moved projects, so funder
  pages drop it. The holder can remove those entries afterwards.
- **Earlier theory versions** stay in the holder's account, linked from
  nowhere once the page has moved, unless the new owner lists one as a
  reading.
- **Contributors** keep their own contribution records. Those point at the
  old project; the new page lists them again by copy, and a contributor can
  confirm the new page later (itfti-website#99).

## Removing instead

If the new owner wants a fresh page with nothing carried over, the holder
can still remove the old page. Prefer a move whenever the old page has been
shared: a move keeps the old address working.

## Build order

1. **Records:** `offeredTo` and `movedFrom` in ItF `tools/itfti-records`,
   with examples; the draft checker accepts `movedFrom`.
2. **App:** offer, start-from, and confirm in the project editor; the
   offered-to prompt on the public page; "started from" in About this
   record. Impeccable critique before the PR.
3. **Server:** sync the rules; `project_offer`, `project_move`, and
   `movedFrom` in `project_publish`; confirmation page variants.
4. **Guide:** the handover in `references/project-draft-handoff.md`.

Then the first real handover: Nagasaki Living Lab.
