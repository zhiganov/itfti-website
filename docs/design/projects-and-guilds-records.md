# Projects and guilds on ATProto: record design

**Date:** 2026-12-03. **Status:** a design, with draft lexicons in
[`tools/itfti-records`](https://github.com/zhiganov/impact-to-funding/blob/main/tools/itfti-records/README.md). Nothing is published.
The member-space design ran on a local PDS 0.6.1 on 2026-12-03, with invented
accounts ([stage A results](https://github.com/zhiganov/impact-to-funding/issues/21#issuecomment-7372257812)); groups haven't been tried. All examples are
fictional.

**Changed 2026-12-04:** projects now use their own record, `org.itfti.project` (key `tid`), which can sit in a person's account or a project's. `org.itfti.group` covers guilds only. See [Project pages](project-pages-design.md).

ItF needs projects and guilds that several people contribute to. This design
gives them one set of record types that work in three places:

1. **Public repos**, for work anyone may read. Works today.
2. **A member space on an ordinary PDS**, for a small project with a member
   list. Works with stable `@atproto/pds` 0.6 (30 November 2026).
3. **A space in an Atmosphere group**, for a guild or project that needs roles.
   Works with a group host that implements the
   [Atmosphere Groups spec](https://tangled.org/atmospheregroups.org/spec/blob/6bb0f3a81381722e627432a0d3473cc12e31f0a1/spec.md),
   such as [group-host](https://knotless.dev/chadtmiller.com/group-host).

ItF builds an app that reads and writes these records. It doesn't build a
group host.

## How the three places differ

| | Public repos | Member space on a PDS | Group space |
|---|---|---|---|
| Who the project is | Optional: a project account, or just a name and link | An ordinary ATProto account that owns the space | A group account on a group host, with no single owner |
| Who can read | Anyone | The member list (or the public, if the owner allows) | Roles chosen by the group |
| Who manages members | Nobody | Whoever holds the project account | Members whose roles allow it |
| Writing as the project | Whoever holds the account | Whoever holds the account | Any member whose role allows it, through the host's sign-in |
| Record addresses | `at://did/collection/rkey` | `at:space/...` | `at:space/...` |
| Good for | Public contributions and profiles | A small team with a private workspace | Guilds, larger projects, anything needing roles, invites or moderation |

In every case, each contributor writes their own records from their own
account. Only facts about the project or guild itself are written as the
project.

The member-space option has one weak point: one person holds the project
account's password, so they alone can change the member list or write as the
project. That's acceptable for a small team and is the main reason to move to
a group later.

## The space type

Private shared work lives in one ItF space type:

| Space type | Key | Title | Collections |
|---|---|---|---|
| `org.itfti.work` | `self` | Shared work | `org.itfti.contribution`, `org.itfti.need`, `org.itfti.decision`, `org.itfti.concern` |

In a member space, the project account creates it with the
`com.atproto.memberspace.policy`, optionally limited to ItF's apps with
`allowedApps`. In a group, the group creates it with `org.atgrp.policy`,
granting `read` and `write` to the roles it chooses. The records are the same
either way. Grain does the same thing with its own space,
`social.grain.group.pool`.

The space type is also what people consent to in OAuth: "access to your ItF
shared work". Keep it to ItF's records only.

## The records

Names are proposals. They follow the live `org.itfti.profile`.

| Record | Written by | Key | Where it lives | What it holds |
|---|---|---|---|---|
| `org.itfti.profile` | a person | `self` | public repo | Exists and is live. Unchanged. |
| `org.itfti.group` | the project or guild | `self` | public repo, or a group's `meta` space | `kind` (`project` or `guild`), areas, a link to its `itf-manifest.json`, report links. Name and description come from `org.atgrp.about` when it's a group, so they aren't duplicated; otherwise this record carries `name` and `summary`. |
| `org.itfti.contribution` | a contributor | `tid` | public repo, or an `org.itfti.work` space | As in the [records sketch](itf-records-sketch.md), plus a project `did`. In a space, the project is the space's owner, so the field can be left out. |
| `org.itfti.need` | a contributor or the project | `tid` | public repo, or an `org.itfti.work` space | As in the sketch. A need in a space reaches only its readers, which solves the sketch's "members-only needs" gap. |
| `org.itfti.decision` | the project, or an approver | `tid` | an `org.itfti.work` space, or public | One decision on an exact version: what was decided (a strong reference: URI plus CID), the rule used, who approved (DIDs) and the outcome (`approved`, `rejected`, `deferred`). From ItF#16's model. |
| `org.itfti.concern` | the person raising it | `tid` | wherever the decision is | An objection or open concern, in its author's own words and repo, pointing at the decision. A withdrawn concern is updated to `withdrawn`, not deleted, so the record keeps it. That's the gap community-admin#175 found in Community Admin. |
| `org.itfti.supports` | a guild | `tid` | public repo, or the guild's space | "This guild supports this project": the project (a `projectRef`, with the uri of its `org.itfti.project` record when it has a page, since one account can hold several; changed from a bare DID on 2026-12-14), what the support covers, and a period. One-sided: it says nothing about the project's agreement. |

### Three layers that describe an account

Added 2026-12-12 (strategy in #117). A guild or project account can be described by up to three records. Each says something different, and none repeats another:

1. **Who it is:** name and avatar, from the Bluesky profile, or from `org.atgrp.about` for an Atmosphere group.
2. **What kind of entity it is:** legal name, type, location and founding date, from Hypercerts' `app.certified.actor.organization` (key `literal:self`), when the account has one (#136). It's optional and never required of a guild, because many guilds aren't legal organisations.
3. **What it does in ItFtI:** `org.itfti.group` for a guild, `org.itfti.project` for a project.

So `org.itfti.group` carries no organisation facts (legal name, type, location, founding date), just as it takes its name from layer 1 when there is one. A guild and an organisation are different things: many guilds are informal, and many organisations (a funder, a charity running one project) aren't guilds. When both apply, the records sit side by side on the same account.

### Changes to the sketch's records

- `projectRef` gains an optional `did`. `name` and `uri` stay for projects
  with no account.
- `scope` keeps `ca-community` and `atproto-group`. A record inside a space
  doesn't need a scope: the space is the scope.
- `sharedWith` stays a list of DIDs who agreed to be named. Each of them can
  write their own contribution record too; neither copy is authoritative.

## Rules that follow from the protocol

- **Private records can't be linked from public ones.** There is no `at://`
  form of a space record. A public record mustn't point into a space, and
  shouldn't reveal that the space exists.
- **Refer to exact versions.** A decision points at a URI plus CID, so a
  later edit doesn't inherit the approval.
- **Spaces control access; they don't encrypt.** The PDS, the group host and
  every authorised app can read the records. Don't put anything there that
  members haven't agreed those services may see, and don't send it to an AI
  model without separate consent.
- **Leaving keeps history.** Removing a member stops new access. Their past
  records stay in their own repo, and copies held by readers can remain.
- **Read through the writer set.** Removing a member doesn't stop their own
  PDS accepting new records into the space. The space host's writer set marks
  them as removed, so an app reads the writer set first and ignores repos it
  lists as removed. Found in stage A.
- **Label former members' records.** After removal, other members can still
  read the person's earlier records. An app shows them as from a former
  member, not as current work.
- **A refusal looks like absence.** A non-member gets "not found" whether the
  space exists or not, both when reading and when asking for access. An app
  can't tell "access denied" from "deleted" by the error alone, so it says
  "not found or no access".
- **Governance stays with the group.** The Groups spec leaves it out of
  scope. `org.itfti.decision` records what a group decided under its own rule;
  it doesn't choose the rule.

## What this doesn't cover

- **Recognition between groups beyond `supports`.** A project acknowledging a
  guild, or two guilds sharing credit, needs its own design.
- **Money.** No allocation, weights or payment records (ItF#8).
- **Moderation.** Groups have it built in; member spaces don't. A member space
  relies on the owner removing members.
- **Migration.** Moving a project from a member space to a group means
  copying its records into the group's space. The records fit unchanged, but
  their `at:space/` addresses change, so decisions pointing at old addresses
  need a mapping.

## Open-source group host

[group-host](https://knotless.dev/chadtmiller.com/group-host) (Apache-2.0 or
MIT, Rust and SQLite) implements the Atmosphere Groups spec. It released 0.10.0
on 2 December 2026 and is marked beta. Grain uses it for its groups. It
includes a web console, an `atgrp` command line tool, and an MCP server that
lets an AI app act as a member. Its `just dev` starts a reference PDS, a PLC
directory, the host and the console on one machine, which could make a fully
local test possible without a public domain. Running it in production needs a
domain with wildcard handles, a reverse proxy and careful key backups: it holds
the key that signs each group's identity. Checked by reading its repository
only; nothing was run.

## Next steps

1. Done: draft lexicons and fictional examples, validated, in
   [`tools/itfti-records`](https://github.com/zhiganov/impact-to-funding/blob/main/tools/itfti-records/README.md).
2. Partly done: the records worked in a member space on a local PDS 0.6.1
   ([stage A](https://github.com/zhiganov/impact-to-funding/issues/21#issuecomment-7372257812)). Next is the same records in a group on group-host's local
   setup (ItF#21).
3. Decide the namespace before publishing anything (ItF#10).

## Sources

Read on 2026-12-03: the
[Spaces beta](https://github.com/bluesky-social/proposals/blob/9624615ac48b9c77ee1a37967e3dc8c13865dfc9/0016-permissioned-data/README.md),
the [Atmosphere Groups spec](https://tangled.org/atmospheregroups.org/spec/blob/6bb0f3a81381722e627432a0d3473cc12e31f0a1/spec.md),
the `@atproto/pds` 0.6.0 changelog, group-host's README at `d14e439` and
Grain's `docs/groups.md`. Related: the [records sketch](itf-records-sketch.md),
the [guild workflow assessment](guild-workflow-assessment.md) and the
[guild curation assessment](guild-curation-assessment.md).
