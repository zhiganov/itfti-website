# Fictional curation case: two guilds, one shared contribution

**Entirely fictional.** This extends the [Harbour story](guilds-itfti-atproto.md)
for the [curation assessment](../guild-curation-assessment.md). The people,
work, policies, decisions, permissions and reviews are invented. Labels such as
"P1 revision 1" are names used in this story, not JSON fields, real DIDs or CIDs,
or records anyone could deploy.

## The same work, selected two ways

Sol's maintenance account, version 1, describes work on Lantern Tools and its
limits. Ren's guide, version 1, and Ivo's guide testing are separate pieces of
shared work. The tool is older than Harbour, so none of this credits its whole
history to a guild. Existing funding and the real cost of the work aren't known,
and the story invents no amount and no second request for the same maintenance.

Harbour's policy P1, revision 1, recognises maintenance, care and enabling work
that supports learning in period A. Mira may curate the public selection. A
policy change needs both Mira and Ren, under the guild's rule. Mira's role as
curator comes from that rule, not from a protocol role, and doesn't make Mira an
independent reviewer. Selection H1, revision 1, is approved separately for its
public audience, with its credit and disclosure limits.

Quiet Tools has its own policy, Q1 revision 1, focused on technical reuse. Ren
curates its selection and says, where allowed, that Ren is a collaborator, not
an independent evaluator. Neither guild's policy has any authority over Sol's
own account.

| Fictional selection | What the curator selects and why | What it doesn't show |
|---|---|---|
| Harbour H1, under P1 | Mira selects Sol's maintenance account as work that enables shared practice, alongside guide and care work cleared for public use. | That accessibility improved, that the guild deserves sole credit, or that every member approved. |
| Quiet Tools' selection, under Q1 | Ren selects the same maintenance account for possible reuse, noting that accessibility effects are unknown. | Independent confirmation, new work, a second outcome or a second maintenance cost. |
| Sol's own view (optional) | Sol points to the maintenance account, describes Sol's role, and can acknowledge the specific statements that match. | Agreement with either guild's whole policy, the right to speak for them, or a complete portfolio. |

The two guilds can read the same account differently without changing it. If
Sol publishes no view of Sol's own, neither selection is disproved. If both sides
acknowledge the account, that still isn't independent verification. Neither
guild owns the other's support document.

Ivo isn't a Harbour member. Crediting Ivo's testing doesn't require joining or
give access to private spaces. Tavi is a member with nothing to report for
period A, which doesn't make Tavi inactive. Ren declines public credit for a
separate newcomer-support activity, with no penalty. The public selection simply
leaves that out: no placeholder row, no hint of a hidden contributor, no reason
given. Only this narration mentions it.

Any ATProto identity would be referenced by DID, with the handle as a
changeable label. The story creates neither, doesn't merge identities by name,
and needs no account from people who don't use ATProto. The `itf-manifest.json`
local IDs aren't identity fields.

## A new policy doesn't rewrite history

Mira and Ren approve policy P2, revision 1, which selects only documented,
reusable work. The policy says this can leave out care and other less visible
work, and that being left out doesn't mean the work was unimportant or didn't
happen. Neither policy sets weights, seniority rights or money.

Mira prepares a new candidate, H2, under P2, selecting guide version 2 and the
maintenance account. H2 replaces H1 only if it's approved. H1 stays on record as
a selection made under P1. It isn't relabelled, and it isn't made to look as if
P2 always applied. Approving the policy doesn't approve H2's exact wording or
every new use of contributors' material, so H2 waits for its own approval rather
than inheriting H1's.

The peer checklist from the Harbour story covers guide version 1 only. It
doesn't review guide version 2, Sol's account, H1, H2 or either policy. A MAC, a
CID, a signature or a group DID can't create those reviews. Nothing is called
certified.

Ren worries that the narrower policy under-credits enabling work. That's a
disagreement about policy. It doesn't claim guide version 2 is wrong, and it
isn't a moderation matter. Mira and Ren keep the concern and their decision on
record through the usual versioned process. The story invents no appeals body.

## A permission change, a withdrawn review and a correction are different

Suppose permission to quote a source excerpt changes. Mira stops that use while
checking what's still allowed, then rewords anything that depended on it. That
doesn't let Mira withdraw the peer review for the reviewer, or declare the work
false. If the required credit can't be given safely, Mira leaves the material
out or presents it another way, rather than misstating who wrote it.

If the reviewer withdraws their own finding instead, it's no longer shown as an
endorsement, and Mira doesn't replace it with Mira's own words. A factual
correction to a work account needs its own new version and an explanation.
These changes can update a public view Mira controls. They can't remove copies
held elsewhere, and they don't justify keeping private history that shouldn't
be kept.

If Sol leaves later, the maintenance account can stay, marked as past work. It
doesn't mean Sol is still a member, endorses P2 or withdraws earlier work. A
private affiliation stays out. No social graph, roster export or automatic
identity matching is needed.

## How another tool could read this today

A prose account can carry the curator, the policy and its version, the selected
work and its version, the meaning, the limits, and how corrections and approval
work. A person's or collective's `itf-manifest.json` can use the existing subject,
description, report-reference and limitation fields for discovery. It gains no
policy, selection, contributor or DID fields from this story. `derivedFrom`
applies only to a transformed support document, not to sources a curator
mentions.

A tool reading this mustn't infer an enforceable policy, checked evidence,
current authority or an independent review from the prose. Missing meanings and
deliberate omissions stay visible without revealing private items. Writing these
records natively, Spaces compatibility and curation across different apps
haven't been tested. Reading it locally is useful, but doesn't show that it works
across apps, that the group approved it, or that it helps anyone.
