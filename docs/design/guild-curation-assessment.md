# Guild curation: policy, credit and portable views

**Date:** 2026-11-09. **For:** [ItF#52][I52].

When a guild selects and presents its members' work, readers need to know who
chose what, under which rules, and what the selection means. This assessment
asks whether ItF needs a new format for that, and answers no. A readable,
versioned policy and a named curator's selection are enough. Existing support
profile fields cover discovery, used only for what they already mean. Nothing
new is built: no extension, record type, registry or certification service.

The [fictional curation case](examples/guild-curation.md) follows two guilds'
selections and a policy change through these rules.

## 1. Who is claiming what

Keep these apart, even when one person does several of them:

| Statement or action | What it means | What it doesn't mean |
|---|---|---|
| Work and contribution | The author's own account of selected work, their role, the period and the limits. | Sole ownership of shared results, current guild membership or verified impact. |
| A curated selection | A named curator chooses or interprets specific work under a stated policy version. | That the contributor agrees with the interpretation, independent confirmation, or a ranking. |
| The guild's public view | An exact public version, published by whoever actually has the guild's authority to publish. | Every member's endorsement, access to private spaces, project approval, or the power to bind contributors. |
| A scoped review | A finding about the exact work and evidence examined, with conflicts and limits. | A review of a new selection, an edited report or a policy. Being a member or being selected isn't a review. |
| Allocation | A separately authorised decision about money, under real terms. | Curation weights or a right to payment just because work was selected. |

For each view, name the curator, the author, the publisher, the subject, the
contributors, any reviewer and whoever decides about money. A group DID or the
account that posted the record doesn't settle all of those. If nobody is known
to have authority to publish for the guild, present it as one curator's own
selection, not an approved guild view.

## 2. What a policy and a selection need to say

These are things to say in prose, not fields in a schema. One document can hold
them all. Leave unknowns marked as unknown, and keep private agreements out of
public views. A small guild can state its policy in a few sentences: its
purpose, who curates and how to ask for a correction.

| What to say | Why the reader needs it |
|---|---|
| Purpose and scope | The field, period or other boundary, why work is selected, and what being left out means. A selection is partial: it isn't a roster or proof there's no other work. |
| Policy and version | Which policy and which revision the selection uses. A new policy doesn't relabel old selections, and a link to a page that can change isn't a version. |
| Who curates and who can change the policy | Who curated, their basis for speaking for the guild, who can revise the policy, and how this version was decided. Use the community's own rule; don't invent a committee or assume consensus. |
| Selected work | Cleared references to the work, with versions where known, the role and period, and the curator's interpretation and limits. Label anything drafted with AI as AI-assisted. Keep "the source says", "we checked" and "the versions match" apart. |
| Conflicts | Known interests, co-authorship or limits on independence. Don't reveal a private association just to fill this in; narrow or drop an independence claim instead. |
| Corrections and challenges | How to question or correct the selection or the policy, and who can change what. If nobody is responsible, say so. A status link isn't an appeals service. |
| What's shared and what happens later | What can be shared with this audience, and how declined credit, changed permissions, corrections and past membership are handled. No complete public graph, and no recall of other people's copies. |

The full working basis doesn't have to be public, but the public text must carry
the qualifications a reader needs. If that can't be done safely, narrow the view
or don't publish it. Never expose private sources, identifiers, digests,
affiliations, allegations, or the fact that they exist.

## 3. Use what exists before inventing a type

The [content design in ItF#14][C14] already separates authors, subjects,
contribution context, exact references, disclosure and life cycle. Its
[correction about funding references][C14F] and [later URI warning][C14U] still
apply. The table below compares meanings; it isn't a wire format. The Hypercerts
rows reuse ItF#14's look at source `444b3145569dee21e2507a8ba1981adb171d72f4`,
package `2.0.1`. Nothing was rechecked for this assessment.

| Existing piece | What it can carry here | What it can't |
|---|---|---|
| ItF#14's content packet | The policy and version, curator, subject, sources, interpretation, limits and corrections, as attributed prose with version references. | A policy a machine can enforce, a shared editor or a complete record format for selections. |
| Hypercerts activity, contribution and collection records (optional, from ItF#14) | Work, contributors or groupings, where their meaning fits. Not chosen as a dependency here. | A grouping isn't curation under a policy, an endorsement, legal authority or credit for impact. Their optional weights don't gain those meanings. |
| Hypercerts attachments and evaluations (optional, from ItF#14) | An attachment can carry an account people agreed to share. An evaluation is for real evaluation, not selection. | A link or score loses the policy, consent, corrections and review scope. Listing evaluator DIDs doesn't prove they took part or were independent. |
| [Support profile](https://github.com/zhiganov/impact-to-funding/blob/main/references/support-profile-contract.md): `publisher`, `subject`, `limitations` | A person or collective as the subject, who published it, the roles and the selection's limits. | The publisher isn't necessarily the curator or payee. Local subject IDs aren't DIDs. There are no contributor or guild lists, DID fields, private policies or membership graphs. |
| Support `reports` and local `reportRefs` | Links to selected public accounts with their scope, revision when known, and limits. The account can explain the curation in prose. | Not a typed link to a policy or selection, or a full evidence graph. Don't file a policy as a report just to get a link field. Unknown versions stay unknown. |
| Support `canonicalUrl`, `statusUrl`, `derivedFrom` | Where the support document lives; where corrections are; the exact source a transformed support document came from. | Not a global identity, a guaranteed history, a list of curated sources or a shortcut to mutual recognition. `derivedFrom` isn't for the selected work or the policy. |
| Groups metadata, roles and membership | The group's technical relationships and capabilities. | Curation meaning doesn't belong in membership or role fields. Technical access isn't permission to publish, consent, review or allocation. |

**Decision: document it; change no format.** A reader can see who selected
which version of which work, under which policy and with what limits, from an
attributed account. Nothing today needs machine-readable policy links or a new
exchange type. Support-profile tools can check their own fields. They can't
verify the policy, the approval, identities or the account's truth.

If a structured tool reads this later, it should say what it loses rather than
claim a perfect round trip. A prose policy can't be executed. Links between
sources, reviews and permissions may stay unstructured. Private facts may be
left out on purpose. Validators may not support the chosen Spaces version. A
page that can change, a matching name or a revision label doesn't prove the
version or consent. Don't fetch, merge identities, mint IDs or pick the latest
content to fill a gap. A meaning that isn't supported stays unsupported. An
extension needs a real consumer and a deliberate format decision.

## 4. Versions, disputes and leaving

Keep four versions apart: the selection, the policy, the work or report, and
what a review covered. A selection stays under the policy it used. To re-select
under a changed policy, make a new, attributed candidate, explain the change and
get whatever approval and disclosure the new view needs. Old consent and old
reviews don't carry over.

Use the existing processes: [decisions and dissent in ItF#16][C16],
[disputes and moderation in ItF#19][C19] and [portability in ItF#20][C20]. Don't
create another governance or appeals system.

- Disagreeing with a selection or a policy isn't abuse, a review challenge or
  proof the work is false. Keep the objection and the outcome, as far as
  allowed, without publishing private allegations.
- If whoever holds a source changes how it may be used, stop the affected uses
  while checking scope and retention, then reword against what's still allowed.
  That doesn't withdraw anyone's review or disprove the work.
- A reviewer controls their own finding. A curator can't rewrite it or keep
  showing a withdrawn finding as a current endorsement.
- A contributor can decline public credit or later association without losing
  membership. Don't falsify authorship or drop credit a source licence requires:
  leave the material out or present it differently. Declining association
  doesn't delete other people's legitimate statements or copies.
- Leaving doesn't retract earlier work or open dissent, and isn't a current
  endorsement. Keep only the history that's allowed. A correction notice can
  replace removed content, and missing history stays marked as missing.

## 5. Personal and guild views, and weights

A person and a guild can each publish an `itf-manifest.json` support view, or
either can publish alone. Each has its own publisher and its own editable
version, and neither owns the other's. A transformed support document follows
the contract's derivation rules rather than claiming independent authorship.
Both point to the same versioned shared work rather than copying its outcomes,
reviews, ownership or funding need. A missing view from the other side doesn't
disprove a contribution, and two sides acknowledging each other isn't
independent confirmation.

Non-members can contribute, and members can have nothing to report in a
period. A missing affiliation isn't inactivity. Use DIDs to identify ATProto
accounts and handles as readable labels. Don't merge identities by name or
handle, and don't require ATProto accounts. Don't put a DID in a support
profile's local ID or invent an identity field.

**Default: no numerical weights.** If a real use later needs one, record what it
means, who owns it, the policy version, scope, period, uncertainty, conflicts
and how to challenge or update it. Fading old weights can limit entrenchment
but can distort past recognition, so neither is a default. A weight isn't an
impact percentage, an independence score, a payment share, a vote or control
over someone else's story. [Allocation policy, ItF#8][I8], stays separate.

## 6. Limits

- The [guild workflow assessment](guild-workflow-assessment.md) maps where
  things live in ATProto. Group membership and access, app contributions and
  recognition, and curated public views stay separate. Members' records stay on
  their own hosts, and group views name the actual editor and approval basis.
  No group session supplies collective consent.
- Spaces aren't end-to-end encrypted, and access isn't consent to send content
  to an AI model. Private MACs aren't public attestations. Signatures, CIDs and
  DIDs don't prove truth, independence or impact. A public version needs its own
  approved content, not a private export labelled certified. No roster or
  private policy is exported automatically.
- No deployed member PDS, group host and client, test accounts, terms, costs or
  owner exist yet ([ItF#10][I10], [ItF#21][I21]). ItF#29 stays deferred. This rests on
  the pinned designs and the accepted support contract, not on a deployment or
  user testing. No sources were collected and nobody was contacted.

[I52]: https://github.com/zhiganov/impact-to-funding/issues/52
[C14]: https://github.com/zhiganov/impact-to-funding/issues/14#issuecomment-6647672210
[C14F]: https://github.com/zhiganov/impact-to-funding/issues/14#issuecomment-6647784597
[C14U]: https://github.com/zhiganov/impact-to-funding/issues/14#issuecomment-6677072024
[C16]: https://github.com/zhiganov/impact-to-funding/issues/16#issuecomment-6665079951
[C19]: https://github.com/zhiganov/impact-to-funding/issues/19#issuecomment-6676914321
[C20]: https://github.com/zhiganov/impact-to-funding/issues/20#issuecomment-6676813792
[I8]: https://github.com/zhiganov/impact-to-funding/issues/8
[I10]: https://github.com/zhiganov/impact-to-funding/issues/10
[I21]: https://github.com/zhiganov/impact-to-funding/issues/21
