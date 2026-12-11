# Project pages: design

**Date:** 2026-12-04. **Status:** slices 1 to 4 are live. The records
remain drafts. All examples are fictional.

A project page is a public page for one project at app.itfti.org. It shows
what the project is, who works on it, its reports and its theory of change, drawn as
a diagram. Personal profiles already work this way for people. Projects need
their own page so builders can publish them, starting with Artem's own.

This builds on [Projects and guilds on ATProto](projects-and-guilds-records.md)
and changes one thing in it: who holds a project's record (see below).

## Who holds the record

Decided on 2026-12-04: **both, starting personal.**

- **In a person's own account.** One record per project, so a person can hold
  several. The person is its only editor. This is how projects start, and needs
  no new account.
- **In a project account or a group.** The same record type, for when others
  need to edit it. Moving means writing the record in the new place and
  marking the old one as moved (below).

The records design gave projects an `org.itfti.group` record with the key
`self`, one per account. A person with several projects can't use that. So:

- **New: `org.itfti.project`**, key `tid`, in any account. It holds the project.
- **`org.itfti.group` becomes guilds only.** Its `kind: project` is dropped.
  Nothing is published yet, so the change costs nothing.

### Contributors

The page lists the people the owner names. A listing alone proves nothing, so
the page shows two states:

- **Confirmed:** the person has written an `org.itfti.contribution` in their own
  account that points at this project (`projectRef.uri`).
- **Named by the project:** no record from them yet.

Each contributor can confirm or leave without asking the owner. Leaving means
deleting their contribution record. They then show as named only, until the
owner removes them.

## The records

### `org.itfti.project`

| Field | Required | Notes |
|---|---|---|
| `name` | yes | Up to 120 graphemes. |
| `summary` | no | Up to 300 graphemes, as in the profile. |
| `areas` | no | Up to 8, as in the profile. |
| `links` | no | Up to 8 `{label, url}`: website, code, docs. |
| `status` | no | Open values: `active`, `paused`, `ended`. |
| `contributors` | no | Up to 50 DIDs, named with their agreement. |
| `reports` | no | Up to 10, the profile's `reportLink`. |
| `supportProfile` | no | A link, as in the profile. |
| `readings` | no | Up to 10 strong references to `inferred` theories of change by other people that the owner chooses to show. |
| `offeredTo` | no | The DID of the account the holder offers the page to ([handover](project-handover-design.md)). |
| `movedFrom` | no | The `at://` URI of the project record this page was started from. |
| `movedTo` | no | The `at://` URI of the record that replaces this one. |
| `createdAt`, `updatedAt` | `createdAt` | Datetimes. |

### `org.itfti.theoryOfChange`

A separate record, key `tid`, so a project can keep versions and so someone else
can publish a reading of it in their own account.

| Field | Required | Notes |
|---|---|---|
| `project` | yes | A strong reference (URI plus CID) to the project record it describes. |
| `view` | yes | `stated` (what the project says it does) or `inferred` (someone's reading of what the work suggests). These are two of the four views in the [reconstruction playbook](https://github.com/zhiganov/impact-to-funding/blob/main/playbooks/reconstruct-theory-of-change.md). |
| `title` | yes | Up to 120 graphemes. |
| `period` | no | What time it covers. |
| `nodes` | yes | Up to 40. Each: `id`, `kind` (`activity`, `output`, `outcome`, `impact`, `condition`), `label` (up to 120 graphemes), optional `note`. |
| `links` | yes | Up to 80. Each: `from`, `to`, `support`, optional `relation` (`causes` by default, or `condition`), `mechanism`, `assumptions`, `evidence` (up to 5 `{title, url}`). |
| `uncertainty` | no | The biggest gap or open question, in words. |
| `createdAt`, `updatedAt` | `createdAt` | Datetimes. |

`support` uses the [claim guidance](https://github.com/zhiganov/impact-to-funding/blob/main/references/claims.md)'s words:
`supported`, `partly-supported`, `insufficient`, `conflicting`, `not-assessed`.
They're judgements with reasons, not measurements, and the page says so.

Every link carries its own support label. A pathway is a set of claims, and a
diagram that draws them all the same way would present guesses as findings.

**Whose diagram the page shows.** The latest theory of change written by the
account that holds the project. An "Earlier versions" link lists older ones by
date, each viewable on its own. An `inferred` reading by someone else appears
only if the owner lists it in `readings`; otherwise anyone could pin a critical
reading to someone else's page. Its author can delete it at any time, and the
page then shows the reading as withdrawn rather than silently dropping it.

**Exception: unclaimed pages.** Decided 2026-12-04: an ItFtI-run account can
publish pages for projects that haven't joined, each with an `inferred` reading.
The page says the project didn't write or endorse it. The project can claim the
page or ask for removal. Open choices are in
[ItF#198](https://github.com/zhiganov/impact-to-funding/issues/198).

## Drawing it with Mermaid

The record stores the theory of change as structured data. The page turns that
into a [Mermaid](https://mermaid.js.org/) flowchart in the browser. Don't store
Mermaid text in the record:

- **Every link can be checked.** A validator can refuse a link to a missing node,
  a missing support label or an oversized graph. Free Mermaid text can't be
  checked that way.
- **Labels can't inject anything.** The generator escapes every label. Free
  Mermaid text would be parsed with whatever the author wrote.
- **Other apps can draw it their own way**, or as a list, without parsing Mermaid.
  The record outlives any one renderer, and Mermaid's syntax changes between
  versions.

### How it's drawn

- **Shapes by kind:** activities and outputs plain, outcomes shaded, impact
  bold, conditions with a dashed border.
- **Lines by support:** `supported` is a thick line, `partly-supported` a plain
  line, and the other three dotted. Every line is also labelled in words, so
  colour and line style never carry the meaning alone.
- **Direction:** left to right on wide screens, top to bottom on phones. The diagram
  sits in its own scrolling box, so the page never scrolls sideways.
- **Safety:** `securityLevel: 'strict'` (no HTML in labels, no click actions),
  plus escaping by the generator itself.
- **Loading:** Mermaid is large. Load it only on a project page with a theory of
  change, after the text has rendered, and pin the version.

### The text comes first

Under the diagram, the page lists every link in words: "Weekly drop-in
workshops → residents get help with council forms. Supported. How: people bring
forms and get help on the spot. Evidence: attendance log, January to June." That
list is the real content. The diagram is a view of it. Screen readers get the
list, and the diagram has a title and description (`accTitle`, `accDescr`). If
Mermaid fails to load, nothing is lost.

### Checked on 2026-12-04

A fictional Maple Desk theory of change (seven nodes, seven links) was turned
into Mermaid by a 20-line generator and rendered with Mermaid 12.4.1 in Chromium,
in strict mode. It drew as intended. A label holding quotes, brackets, `#` and
`<img src=x onerror=alert(1)>` rendered as plain text, with no image element
and no script run. Not yet checked: phone layout, bundle size, screen-reader
output.

The generated Mermaid for the example:

```mermaid
flowchart LR
  accTitle: How Maple Desk helps residents
  accDescr: A theory of change. The list below the diagram gives every link in words.
  n0["Weekly drop-in workshops"]:::activity
  n1["Plain-language application guide"]:::activity
  n2["Residents get help with council forms"]:::output
  n3["Council keeps the same application process"]:::condition
  n4["Residents complete applications on their own"]:::outcome
  n5["Fewer missed deadlines"]:::outcome
  n6["Residents get the support they are entitled to"]:::impact
  n0 ==>|"supported"| n2
  n1 -->|"partly supported"| n2
  n2 -.->|"insufficient"| n4
  n2 -.->|"conflicting"| n5
  n3 -.->|"condition, not assessed"| n4
  n4 -.->|"not assessed"| n6
  n5 -.->|"not assessed"| n6
  classDef activity fill:#fff,stroke:#8a0000
  classDef output fill:#fff,stroke:#8a0000
  classDef outcome fill:#fbeaea,stroke:#8a0000
  classDef impact fill:#f3d0d0,stroke:#8a0000,stroke-width:3px
  classDef condition fill:#fff,stroke:#8a0000,stroke-dasharray:4 3
```

GitHub renders this block as a diagram, so the same generator gives ItF users
something to look at in a Markdown file without publishing anything.

## Where each part lives

| Part | Repo | Notes |
|---|---|---|
| Lexicons, validator, fictional examples, the Mermaid generator | ItF, `tools/itfti-records` | Next to the other draft records. The generator is a small pure function, shared by the app and ItF. |
| ItF skill | ItF | Writes the theory-of-change record: the reconstruction playbook saves a theory of change in this shape as a local JSON file, and shows it as Mermaid in Markdown. This is the only way to author one at first. |
| Project page and editor | itfti-website, `app/` | `app.itfti.org/project/<handle or DID>/<rkey>`. A profile lists the projects its account holds. |
| Index and MCP tools | itfti-server | `project_get` and `project_search`, as for profiles. Later. |

**Sign-in permission grows.** The app now asks only for `org.itfti.profile`.
Writing projects adds `org.itfti.project` and `org.itfti.theoryOfChange`. People
signed in already will be asked to approve again. Say that on the consent page.

## Slices

1. [x] **Records:** lexicons, validator tests and fictional examples, plus the
   Mermaid generator with tests for escaping, limits and missing nodes. In ItF.
2. [x] **Read-only page** in the app, with the text list and the diagram. Checked
   on desktop and phone with fictional records on a local PDS.
3. [x] **ItF output:** the skill saves a theory of change as a record-shaped JSON
   file, checked against the lexicon, plus its Mermaid in Markdown.
4. [x] **Publishing** in the app: a form for the project record, and an import for
   the theory-of-change file (like the profile's JSON import), with preview,
   publish and unpublish. No diagram editor. Then Artem publishes his own
   projects.
5. **Contributors and readings:** confirmed versus named, from contribution
   records, and the owner listing others' readings (moved here from slice 4).
6. **Index and MCP tools** in itfti-server.
6b. **Publishing from an agent** through the hosted MCP: `project_publish` and
   removal tools that return a link the person approves in the browser.
   Added 2026-12-04 after a plugin playtest. Brief: itfti-server
   `docs/plans/2026-12-04-project-publishing-mcp-brief.md`.
7. **Moving** a project to a project account or a group.

## Decisions

Made by Artem on 2026-12-04:

- **Namespace:** `org.itfti.*`, matching the live `org.itfti.profile`.
- **Authoring:** no diagram editor at first. The ItF skill writes the theory of
  change, and the app previews and publishes it. A list editor can come later if
  people ask for one.
- **Versions:** the page shows the latest, with an "Earlier versions" link.
- **Others' readings:** shown only when the owner lists them in `readings`. The
  author can withdraw one; the page then marks it withdrawn.

Made by Artem later on 2026-12-04:

- **Seeding, publish first:** an ItFtI-run account publishes unclaimed project
  pages with outside readings before asking the projects. Projects can claim or
  remove their page. This is an exception to "Others' readings" above. Details
  and open choices: [ItF#198](https://github.com/zhiganov/impact-to-funding/issues/198).

## Limits

This design hasn't been tested with people. A diagram can make a theory look
more settled than it is. The support labels and the text list are there to
counter that, but whether readers notice them is unknown.
