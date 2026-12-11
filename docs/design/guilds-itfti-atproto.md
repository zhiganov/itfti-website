# ItFtI, guilds and ATProto Groups

**Date:** 2026-11-09. **Status:** a concept note and proposed direction. Nothing
here is built, and no protocol change is proposed.

ItFtI is the working name for Impact to Funding (ItF) and Funding to Impact
(FtI) together. It isn't a new repository or standard.

A group of ItF users working together on ATProto can be called a **guild**:
people who keep a field of work going through shared practice, mutual help,
learning and careful stewardship. Funding can support that work, but it isn't
the point of every interaction. Joining a guild needs no application, no
account with a funding service and no public impact profile.

This note explores the idea. It doesn't claim that every chat group follows
Guild Guild's full architecture. The
[fictional example](examples/guilds-itfti-atproto.md) shows how the people
and the technical pieces relate, without real records.

## 1. What two essays contribute

### Guilds: a Reference Architecture (6 June 2025)

[Zargham and Gist's reference architecture][G1] separates three things: doing
the work; deciding membership, credit and weights; and receiving, holding and
distributing money. Its principles include keeping structure minimal, respecting
people's autonomy and being open enough. It describes numerical weights and
Protocol Guild's setup, and it also accepts ordinary bank accounts and manual
payments.

**For ItFtI:** keep helping people contribute and learn separate from deciding
who belongs, how work is recognised and who distributes money. Guilds can supply
relationships and decisions that their members accept. An agent can't create
those by writing records.

### The Prestige Ponzi and the Guild Response (29 June 2026)

[The later essay][G2] describes a loop: recognition attracts money and
contributors, while credit keeps flowing to people who are already visible. It
counts storytelling and fundraising as real work. The problem is when they turn
into control over other people's credit and money. It also warns that a
meta-guild or certification service can recreate the same dependence.

**For ItFtI:** help people understand and examine work themselves, rather than
rely on an ItFtI endorsement. Maintenance, care, facilitation, documentation,
coordination and learning must stay visible even when they produce little that
is easy to count.

Both essays propose mechanisms; this note doesn't test their broad claims about
funding, retention or resisting capture. "Ponzi" in the title is a structural
criticism, not an accusation against any person or guild.

## 2. Who does what

| Who | Useful role | What it doesn't get |
|---|---|---|
| Person | Explore interests, contributions and relationships. Keep a bounded record of work done or planned, and what they learned. | Joining doesn't reveal their personal reasons, prove they're a unique person or hand over their portfolio. |
| Shared project | Keep its own purpose, theory, evidence and agreed responsibilities. | A contributor's account or a guild's link doesn't approve the project's theory for everyone. |
| Guild | Help people work together, recognise contributions, look after shared work and handle disagreement. | Its most visible spokesperson or its admin doesn't own all results or control funding. |
| ItF | Help people ask questions, collaborate, read claims and evidence, and share views they're allowed to share. | An AI summary isn't a group decision, an independent review or an impact score. |
| FtI | Make funders' intentions, opportunities and conditions clear to people allowed to see them. | Appearing relevant isn't eligibility, an offer, a commitment or permission to share private guild material. |
| Funder, fiscal host or allocator | Carry out the responsibilities and terms it has actually agreed and disclosed. | A group DID, wallet, publication or incoming donation doesn't prove any of those. |

People, projects and guilds can each relate to many of the others. Guild
membership isn't a job, project membership, a right to represent others or a
share of money. One contribution can appear in several views without becoming
several outcomes or costs. The existing
[contribution relationships](https://github.com/zhiganov/impact-to-funding/blob/main/references/contributions.md),
[claim rules](https://github.com/zhiganov/impact-to-funding/blob/main/references/claims.md) and
[private crosswalk](https://github.com/zhiganov/impact-to-funding/blob/main/assets/evidence-crosswalk.md) still apply.

### Personal and guild manifests

Both a guild and a person can publish an `itf-manifest.json`. Neither is
required, and neither has to list everyone or everything.

| Published by | What it can show | What it doesn't prove |
|---|---|---|
| Guild | Shared purpose, selected work, support needs, and credit to contributors who agreed to be named. | A complete roster, every member's approval, sole credit, or the right to speak or receive money for everyone. |
| Person | Selected contributions across projects and guilds, with real roles, periods and limits. | A complete portfolio, current membership, the guild's recognition, or the right to speak for it. |

Each can stand alone, and each publisher controls only its own statements. A
reference from one to the other acknowledges a specific relationship at a
specific version. It isn't independent proof or a blanket endorsement, and a
missing reference doesn't disprove a claim.

Membership and contribution are different. A non-member can contribute, a member
can contribute nothing in a period, and past work isn't current membership or
endorsement. People can decline public credit or leave out sensitive
affiliations. Leaving something out doesn't mean someone was inactive.

For ATProto identities, use DIDs as identifiers. Handles are readable labels
that can change, and they aren't tied to Bluesky the app. Neither proves a
contribution or authority. Using ItF without ATProto needs no such account.

Both views should point to the same versioned shared work rather than copy it,
so outcomes, reviews and funding needs aren't counted twice. Separate real costs
are fine when their scope and overlap are clear.

This is a design direction, not a JSON example or a format change. The
[current support profile](https://github.com/zhiganov/impact-to-funding/blob/main/references/support-profile-contract.md) already
allows `person` and `collective` subjects. It has no contributor or guild lists
and no DID fields, but its descriptions and report references can explain the
context. The [curation assessment](guild-curation-assessment.md) found that
documentation is enough for now. Adding typed relationships later needs a real
exchange that requires them, and a deliberate format decision.

## 3. What ATProto adds, and its limits

The [Groups introduction][A1] shows the idea: one group identity and its
relationships can serve several apps. The [Atmosphere Groups spec][A2], which
grew out of that proposal and uses the `org.atgrp` namespace, leaves governance
out of scope. Both it and [Spaces][A3] have been in beta since 1 December 2026.
Spaces controls access but doesn't encrypt content end to end. There's no
working ItFtI setup.

| Protocol piece | Possible guild use | Keep in mind |
|---|---|---|
| Group DID | A group identity that works across apps and survives changes of stewards. | It isn't a legal entity, fiscal sponsor or mandate to speak for members, and it doesn't make claims trustworthy. |
| The group's `meta` and `members` spaces | The group's description, rules, roles and membership, as defined upstream. | They aren't a place for ItF evidence. A space index can be incomplete, so a missing entry doesn't mean there's no private work. |
| App spaces | Shared theories, contribution accounts, review requests, decisions and learning reports, once a record model supports them. | Check existing record models before inventing new ones. No ItF record type, field or app is chosen here. |
| Members' own repos | Keep track of who actually wrote a contribution or review. | Members' data stays on their own hosts, not the group's. Posting as the group isn't the same as posting as a person, and doesn't prove the group approved. |
| Roles, access and group sign-in | Limit what a person or app can do as the group, and what it can read. | Access rights don't mean editorial approval, independent review, group consent, eligibility or permission to pay. A shared session authorised by an admin isn't every member's consent. |
| Separate apps and views | People can collaborate in different apps without rebuilding the group or handing it to one app. | An app that reads the records correctly isn't automatically an editor, allocator or evaluator. Moving data isn't the same as moving a whole workflow. |

In the Groups spec, role grants add up; none can deny what another allows.
Accepting a member changes the roster, not the whole access policy. So a visible
roster doesn't list everyone who can read a record.

A space is a coarse boundary. It can't keep one claim private from one funder.
If two audiences mustn't see the same material, an app filter isn't enough: use
a supported access boundary, publish a separate curated view, or leave the
material out. Hosts and authorised apps can read the data, and group access
doesn't permit sending it to an AI provider or a funding service.

In Spaces, private records are authenticated with MACs, which only
the parties involved can check. They aren't public signatures. Signatures, MACs,
CIDs and DIDs show where a record came from. None proves it's true, independent
or impactful.

Keep three layers separate: **group membership and access**, **contribution
claims and recognition in apps**, and **curated public manifests**. None is an
automatic export of another. Publishing needs its own permission: being on a
roster doesn't allow disclosing that someone is a member.

## 4. Working together before ranking or treasuries

A guild-centred journey could let people:

1. Find shared practice or a project without publishing a personal theory,
   searching for funding or claiming past impact.
2. Agree bounded contributions and the time they can give, keeping project and
   guild purposes separate from personal reasons.
3. Bring permitted accounts, work and concerns into shared reflection. Keep
   contrary findings, unseen work and uncertainty, rather than chasing an
   activity leaderboard.
4. Ask for or give peer review of a specific version, saying how they're related
   to the work. This isn't independent evaluation.
5. Approve only the statements or decisions they actually agree with. Keep
   dissent and corrections without exposing private memberships.
6. Explore support needs where useful. Only a separately approved view goes to a
   funder or a public profile.

These are proposed behaviours, not instructions to recruit a guild or collect
data. None of them requires a contribution score, treasury, token, wallet,
blockchain payment or formal funding application.

If a guild uses allocation weights, they're its own policy for a stated purpose
and period. They aren't impact percentages or a ranking of people. Recognition,
pay, voting power and editorial authority mustn't be merged into one number, and
payments stay separate.

## 5. Governance that people can see and challenge

Guilds raise questions that the protocol can't answer:

- **Field and membership:** what work counts, how people join and leave, what
  current and past membership mean, and how newcomers can contribute.
- **Credit:** what counts, how shared or less visible work is shown, who can
  make a claim, and how disputes are handled without forcing anything public.
- **Weights, if used:** who chooses the method and period and how it's updated;
  how seniority, current work and dissent count. Letting old credit fade can
  limit entrenchment but can also break promises about past recognition, so it
  shouldn't be a default.
- **Allocation, if used:** the actual money, its purpose, who decides, conflicts,
  who can receive it, how payments work, and how to correct or appeal.
- **Stewardship and disputes:** policy versions, real decision records,
  conflicts and recusal, ways to challenge, and the limits of admins' technical
  power.
- **Leaving and succession:** which records and history stay, how authority
  changes hands, and what obligations continue. Nothing promises deletion
  everywhere or forces a public portfolio.

ItFtI shouldn't become a required guild certifier or funding gateway. Keep its
rules for reading and selecting work open to inspection, keep source versions,
and keep other apps and human judgement possible. Telling the story and raising
money are contributions; they don't give control over allocation. Joining, being
listed or paying for a service isn't proof of merit.

## 6. Existing design and next steps

The ItF Groups designs already cover identity and roles, evidence privacy,
content and review, collaboration, discovery, sync, disputes and leaving
([ItF#11–ItF#20 under the Groups roadmap][I9]). Calling a group a guild doesn't reopen
them. Guild-specific changes need focused issues. Allocation using reports stays
a separate decision under [ItF#8][I8].

Two issues hold the guild-specific work: [native guild collaboration, ItF#53][I53],
and [portable curation policies, ItF#52][I52]. The
[guild workflow assessment](guild-workflow-assessment.md) covers ItF#53's journey
and its mapping to ATProto; its fictional example isn't a live test. The
[curation assessment](guild-curation-assessment.md) and its
[fictional policy-change case](examples/guild-curation.md) cover ItF#52 without
a new format or implementation.

Running any of this needs a supported, deployed member PDS, group host and
client, with test accounts, terms, costs and an owner ([ItF#10][I10]). [ItF#21][I21]
holds the bounded synthetic pilot. Design and fictional walkthroughs can go
ahead before then. A real implementation must check the upstream versions it
uses, the actual permissions, how denial differs from deletion, and what
corrections and handovers can do. Moving a group's repo doesn't carry over its
host's private moderation history, join requests or sign-in sessions.

## Sources and reuse

Read on 2026-11-09. This is our own attributed summary and proposal. It copies
no diagrams or method text and isn't endorsed by Guild Guild, the authors,
Bluesky or any funder. The blog declares all rights reserved, and ItF's licence
doesn't relicense it. Protocol Guild's operation and the essays' claimed
benefits weren't evaluated. No real group, account, record, payment or
participant is represented.

[G1]: https://paragraph.com/@guildguild/guilds-reference-architecture
[G2]: https://paragraph.com/@guildguild/the-prestige-ponzi-and-the-guild-response
[A1]: https://atproto.com/blog/atmospheric-groups-intro
[A2]: https://tangled.org/atmospheregroups.org/spec/blob/6bb0f3a81381722e627432a0d3473cc12e31f0a1/spec.md
[A3]: https://github.com/bluesky-social/proposals/blob/9624615ac48b9c77ee1a37967e3dc8c13865dfc9/0016-permissioned-data/README.md
[I8]: https://github.com/zhiganov/impact-to-funding/issues/8
[I9]: https://github.com/zhiganov/impact-to-funding/issues/9
[I10]: https://github.com/zhiganov/impact-to-funding/issues/10
[I21]: https://github.com/zhiganov/impact-to-funding/issues/21
[I52]: https://github.com/zhiganov/impact-to-funding/issues/52
[I53]: https://github.com/zhiganov/impact-to-funding/issues/53
