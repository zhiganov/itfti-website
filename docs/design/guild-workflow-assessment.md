# How guild members help each other: workflow assessment

**Date:** 2026-11-09. **For:** [ItF#53][I53].

A guild is a group of people who keep a useful practice going together. It's
more than a list of applicants. This assessment asks what ItF needs so guild
members can help each other's projects, and answers: a short guide, not new
software. It adds no new record type, form or score. It also maps each step to
ATProto's proposed Groups and Spaces, so a future app knows where things go.

Read it alongside the [guild concept](guilds-itfti-atproto.md) and the
[fictional Harbour example](examples/guilds-itfti-atproto.md). The example
covers declined help, limited time, changed plans and someone leaving.

## 1. What already exists

Most of what guilds need is already in ItF:

| Existing guidance | What it already covers | What guilds add |
|---|---|---|
| [Contribution guidance](https://github.com/zhiganov/impact-to-funding/blob/main/references/contributions.md) | Bounded roles, chosen portfolios, capacity, shared credit, privacy, past participation. | Using it for help between separate projects. |
| [Collaborative workflow, ItF#16][C16] | Proposals, decisions on exact versions, accepted responsibilities, dissent, learning reports. | Letting a guild help several projects without becoming their approver, and without a report for every exchange. |
| [Report template](https://github.com/zhiganov/impact-to-funding/blob/main/assets/report.md) | Intentions, what happened, failures, learning, resources, next decisions. | Use a short section when it helps. Guilds get no reporting schedule or template of their own. |
| ItF#11–ItF#14: identity, access, privacy and content | Technical access kept separate from who decides. | Mapping the help steps onto those designs. |
| ItF#15 and ItF#19–ItF#20: review, disputes, leaving | Review tied to a version, corrections, dissent, leaving cleanly. | Keeping friendly advice from turning into an evaluation. |

**Recommendation:** leave the skill, the report template and existing formats
as they are. Add this guide and extend the fictional example. The
[curation assessment, ItF#52](guild-curation-assessment.md), covers how guilds
select and present work.

## 2. The help journey

These are things people do, not app states. One account of the work can cover
several steps. A conversation doesn't have to become a record: keep only what
the step needs.

| Step | What happens | What to keep in mind |
|---|---|---|
| Find shared practice | People name work they want to keep going, efforts already under way, and their limits. | People can share a purpose while having different, or private, reasons. Joining a guild doesn't mean agreeing with every project. ItF doesn't supply members. |
| Offer or ask for help | Someone describes a concrete task or question, with the effort and timing they know about. | An offer, a request and an agreement are three different things. Being a member doesn't mean being free to help, and silence isn't a yes. Don't expose a private project just to explain a request. |
| Accept, narrow or decline | Each helper decides what they can do. The project's own decision-makers agree any change to its plan. | Write down the agreed role, scope and period. Nobody can commit someone else's time. Saying no, or not reporting, doesn't count against anyone. Nobody is expected to work unpaid. |
| Do the work | Helpers do what they agreed. That can include care, maintenance, facilitation, coordination or advice. | Describe the actual work separately from plans and benefits. Credit co-authors and enabling work, even without a visible output or a public story. Don't score it or split credit into percentages. |
| Learn and reconsider | At a point people agreed on, they compare what they meant to do with what happened: who was missing, the burden, what's still unclear. | Use the report template or a short conversation. AI can suggest questions; people decide what things mean, and anything drafted with AI is labelled AI-assisted. Advice is not a review of a claim. Someone who helped a project, or shares a guild with it, says so if they later review its claims, and counts as a partner reviewer at most. |
| Change a plan | Helpers revise their own commitments. The project's decision-makers consider the exact new plan under their own rules. | Use ItF#16's versioned decisions. Keep earlier intentions and unresolved objections visible. A summary, silence or a group signature isn't consensus. |
| End or continue | People can finish, reduce or stop helping, leave a guild, or stay on a project. | Note when a role ends, if that's useful and allowed. A replacement needs someone who actually agrees to take it on. Past work and dissent stay in the record. They don't become a current endorsement. |

One guild can support several projects, and one project can draw on several
guilds. People can help without joining. Each project keeps its own purpose and
its own decisions. Nobody has to declare their affiliations before their help
is considered. Membership, effort, pay and contribution aren't measures of a
person's worth.

## 3. Where each step goes in ATProto Groups

In a future app, a guild would keep one group identity across compatible apps,
while people, projects, commitments and public pages stay separate. This map
builds on the [permissions design, ItF#12][C12] and the
[content design, ItF#14][C14], read against the [Atmosphere Groups][A1] and [Spaces][A2] betas (both
released 1 December 2026). No app supports these steps yet.

| Step | Where it lives | What to keep separate |
|---|---|---|
| The guild itself | The group's DID, with its metadata and membership spaces. | A DID identifies an account or group. Handles can change, so they're display names, not identifiers. Being on the roster gives no say over a project or its money. |
| A personal request, offer or contribution | The member's own repo, written with their own session, in the right space. | An ordinary Bluesky login may not support Spaces or grant access to that audience. This assessment defines no new record type for requests. |
| Something the guild writes as a group | Group-authored content, through an authorised group session. | Prefer a session per person: the host checks the person signing in and their current role. If an admin authorises one shared app session, the app must check each acting member's permissions itself. Record who wrote or edited it and on what basis. Neither session means every member agreed. |
| A project's agreement to accept help | Separate proposals and decisions under ItF#16. | Writing as the group doesn't make anyone a project approver or accept anyone's commitment. The protocol doesn't provide a shared editor. |
| Who can see what | The space's boundaries and role grants. | Being accepted on the roster doesn't grant access: role grants do, and they add up rather than override each other. A space's index can be incomplete. A record hidden by an app filter isn't secret. |
| Help from non-members | Whatever channel that person actually has. An authorised member can bring in their attributed account. | Non-members don't get access automatically, and nobody posts as them. If there's no supported route, that help happens outside the app and isn't counted as part of it. |
| Reflection and correction | The same versioned work and decisions, with permitted excerpts and corrections under ItF#16–ItF#18. | A new summary or claim version doesn't inherit earlier review. Access to a space isn't consent to send its content to an AI provider, a funder or another app. |
| A public page | Separately curated personal or group `itf-manifest.json` files. | Neither is required or complete. Nothing private, no roster and no review is exported automatically, and work isn't counted twice. Support fields have no contributor or guild lists. |
| Leaving and handing over | Review role grants, sessions, repos and responsibilities. | Removing someone from the roster doesn't revoke their access by itself. Moving hosts doesn't carry over private join history or sign-in sessions. Copies elsewhere can remain. |

App content goes in spaces made for it, not in the group's metadata. What
members write stays in their own repos. Spaces aren't end-to-end encrypted:
hosts and apps can read them. A signature, CID or DID shows who wrote a record.
It doesn't verify a contribution, a reviewer's independence or an impact.

If two audiences mustn't see each other's material, use a supported access
boundary, share an approved summary, or leave it out. Where the protocol can't
do a step yet, say so. Shared local documents still help people work together.

## 4. Limits

- This guide sets up no mentor pool, check-ins, matching, notifications,
  treasury or service. It doesn't complete [check-ins, ItF#36][I36] or
  [mentor scoping, ItF#37][I37], and doesn't depend on them.
- Claim review stays with ItF#15, curation with ItF#52 and allocation with ItF#8.
- Nothing here has run. Running it needs a deployed member PDS, group host and
  client, with test accounts and an owner ([ItF#10][I10]). [ItF#21][I21] holds the
  bounded synthetic trial. ItF#29 stays deferred.
- No people, accounts, requests or consent were involved. The fictional story
  checks that the explanation is complete, not that it works for users.

[I53]: https://github.com/zhiganov/impact-to-funding/issues/53
[C12]: https://github.com/zhiganov/impact-to-funding/issues/12#issuecomment-6647200776
[C14]: https://github.com/zhiganov/impact-to-funding/issues/14#issuecomment-6647672210
[C16]: https://github.com/zhiganov/impact-to-funding/issues/16#issuecomment-6665079951
[I36]: https://github.com/zhiganov/impact-to-funding/issues/36
[I37]: https://github.com/zhiganov/impact-to-funding/issues/37
[I10]: https://github.com/zhiganov/impact-to-funding/issues/10
[I21]: https://github.com/zhiganov/impact-to-funding/issues/21
[A1]: https://tangled.org/atmospheregroups.org/spec/blob/6bb0f3a81381722e627432a0d3473cc12e31f0a1/spec.md
[A2]: https://github.com/bluesky-social/proposals/blob/9624615ac48b9c77ee1a37967e3dc8c13865dfc9/0016-permissioned-data/README.md
