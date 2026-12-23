# ItFtI impact profiles

A browser app for public personal profiles stored in the author's ATProto
account. It reads Bluesky identity details separately. The existing Astro site
has its own build and stays unchanged.

**Status: live at https://app.itfti.org.** Real-account publication, editing,
unpublishing and republishing were verified on 26 November 2026 in
[website #22](https://github.com/zhiganov/itfti-website/issues/22).
Control of the namespace and actual PDS write/read behavior were verified.
Network Lexicon publication is a recommended interoperability step, not a
technical prerequisite for the first profile.

## Develop and check

Node.js 22.12+:

```sh
cd app
npm ci
npm test
npm run build
npm run dev
```

Open `http://127.0.0.1:4175`. Local OAuth uses the protocol's special loopback
client and the same collection-scoped permissions as production.

```sh
npm run test:browser
```

Playwright uses installed Google Chrome on macOS, or its Chromium elsewhere.
In CI, install Chromium with `npx playwright install --with-deps chromium`.
All nine browser tests passed on 2026-11-17. They intercept account reads and
writes with fictional data. One initializes the real OAuth SDK signed out
without account requests. The suite covers the corrected SDK lifecycle hook,
history/cancel draft preservation and stale lookup completion.
Those fictional checks are separate from the real-account evidence in #22.

## App and record

- `/`: account lookup and the authoring entry point.
- `/edit`: sign in, load the existing record, draft, review and publish.
- `/projects/edit`: manage your own projects. Open one to edit it, or choose **New project**.
- `/projects/edit/<rkey>`: edit, preview and publish a project; import and manage its theory versions.
- `/profile/<encoded DID>`: anonymous public page, keyed by stable DID.
- `/area/<tag>`: public profiles that use a particular area of impact.
- `/project/<handle or DID>/<rkey>`: anonymous page for a project in the account that holds it.
- `/project/<handle or DID>/<rkey>/toc/<rkey>`: a specific theory of change for the project.
- `/oauth/callback`: the SDK's authorization callback.
- `/privacy`: storage, public disclosure, third parties and takedown contact.
- `/client-metadata.json`: generated OAuth metadata for the exact build origin.
- `/lexicons/org.itfti.profile.json`: proposed profile schema for inspection.

The theory-of-change lexicon, the two shared lexicons,
`src/toc-mermaid.mjs` and the Maple Desk diagram fixture are copied from
[ItF commit `c8cee8f`](https://github.com/zhiganov/impact-to-funding/commit/c8cee8f31a8bab34ba2195ed7c3aed5df654a097).
The [project lexicon](https://github.com/zhiganov/impact-to-funding/blob/1c88db3202f09527b9d409387dd56bd79c4066e5/tools/itfti-records/lexicons/org/itfti/project.json)
and [Alder Tool Library draft](https://github.com/zhiganov/impact-to-funding/blob/1c88db3202f09527b9d409387dd56bd79c4066e5/tools/itfti-records/examples/alder-tool-library-draft.json)
are copied from ItF commit `1c88db3`.
The [Maple Desk project draft](https://github.com/zhiganov/impact-to-funding/blob/61f503a048d2176f0fdc1cbfa07357f4eee37557/tools/itfti-records/examples/maple-desk-draft.json)
test fixture is copied unchanged from ItF commit `61f503a`.

## Account creation

Direct sign-in accepts an existing Bluesky handle or ATProto DID. The optional **Need an account?** section opens Bluesky in a new tab. The person chooses **Create account**, then returns with their new handle and approves access to the app's three record collections. Creating an account or signing in does not publish a record.

This is a provider handoff, not native account provisioning or an ItFtI-operated PDS. The provider's own terms and privacy policy cover sign-up. The live new-account verification remains a separate approval in [website #58](https://github.com/zhiganov/itfti-website/issues/58).

The record is `at://<DID>/org.itfti.profile/self`. It adapts the profile draft
in [ItF #102](https://github.com/zhiganov/impact-to-funding/issues/102), keeping
its report basis and state values. Source discussion:
[ItF #7](https://github.com/zhiganov/impact-to-funding/issues/7#issuecomment-6914571752).

The summary, areas and links are the impact content. Areas of impact are
lowercase tags. The public index suggests tags and finds profiles by area.
Report bodies and support pages stay at their linked public URLs. Name, avatar, handle and bio come
from Bluesky's public API and are not duplicated in the impact record.

Creates use `swapRecord: null`; edits and deletes use the loaded CID. Failed
initial reads disable editing. An uncertain write locks further changes until
the source is reloaded. A successful write is followed by a public read-back.
Unpublishing deletes only this app's record.

## Agent-prepared drafts

The editor imports a local JSON draft from an agent. The person still reviews and approves the public record before anything is written.

The draft wrapper is:

```json
{
  "format": "itf.profile-draft/0.1-local",
  "changes": {
    "summary": "A replacement summary",
    "areas": ["One area", "Another area"],
    "supportProfile": "https://example.org/itf-manifest.json",
    "badge": "https://example.org/itf-card.html",
    "reports": []
  }
}
```

Every `changes` field is optional, but at least one is required. Supplied fields replace the corresponding editor fields. Omitted fields stay unchanged. Use an empty string to clear `supportProfile` or `badge`, and an empty array to clear `areas` or `reports`. Reports use the same fields as the profile editor.

The wrapper accepts no account identifiers, record-managed timestamps, credentials or unknown fields. Drafts are limited to 48,000 UTF-8 bytes. The app still reads the current source, preserves `createdAt` and compatible unknown fields, applies its normal validation and uses the loaded CID on publication. Importing changes only the current tab.

See the [fictional JSON example](public/examples/profile-draft-fictional.json). It is also available at `/examples/profile-draft-fictional.json` on the running app.

The project editor accepts `itf.project-draft/0.1-local` by paste or file. A
draft can fill project fields, supply a theory of change, or do both.
If it supplies a `projectUri`, that project must belong to the signed-in
account. Import stays in the tab until the person reviews and publishes it.
Each theory is a new record, so earlier versions stay available until removed.

Use **I don't run this project** or import `project.unclaimed: true` to mark a
page as unclaimed. The page names the account that made it and links to that
account on Bluesky for claim or removal requests. A draft can supply an inferred
theory for an unclaimed project held by the signed-in account. Ordinary project
pages take stated theories only.

## Optional hosted profile MCP

Agents can also connect to `https://mcp.itfti.org/mcp`. This is a separate
[AGPL-3.0 server](https://github.com/zhiganov/itfti-server), hosted on Railway.
Every call needs sign-in, reads included (itfti-server#85), so chat apps sign
in when the connector is added. Its tools cover profile and project reads and
search, drafting, browser-confirmed publication and removal, opt-in chat
publishing, revoking that publishing permission, and sign-out. Public data
stays readable without signing in, in this app and through the index API.

The source record stays in its author's PDS. The server also keeps a public
index, encrypted account sessions, client registrations and pending
confirmations. The static app still reads the PDS directly; it does not use
that index as its source.

Browser confirmation is the default: the server returns a short-lived
confirmation link, and the person opens it, checks the account and exact
action, and confirms in their browser.

At sign-in, **Allow this app to publish or remove text-only ItFtI records**
lets text-only publications, edits and removals be approved in chat. New
theory-of-change diagrams still need the browser. The client must show the signed-in handle and exact
diff and wait for approval of that draft. The server checks the connection's
grant, one-use draft ID and record revision; it relies on the client for chat
approval. Existing connections keep browser confirmation until they opt in.
This hosted sign-in is separate from the browser app's session.

MCP `2025-11-25` is deployed and verified with OpenCode 2.4.3. On the earlier
`9b24501` deployment, live checks covered timestamp-only confirmed updates,
restart persistence, wrong-account refusal and the anonymous rate limit.
On migrated `822469a`, 15 HTTPS checks and OpenCode public reading and
authenticated preparation passed; nothing was published or removed in those
checks. New-profile creation, unpublishing and some lifecycle cases remain
unverified through the MCP; the browser app's checks do not cover that route.
See the [server verification record](https://github.com/zhiganov/itfti-server/blob/main/docs/verification-2026-12-02.md)
and the [client setup guide](https://github.com/zhiganov/impact-to-funding/blob/main/docs/hosted-profile-mcp.md).

## Security and privacy

The official `@atproto/oauth-client-browser` SDK handles discovery, PKCE, PAR,
DPoP, identity verification and refresh. The app requests
`atproto` and `repo:` access to `org.itfti.profile`, `org.itfti.project` and
`org.itfti.theoryOfChange`. Older sessions can still edit profiles. They need a
new approval to write projects. The app never requests access to Bluesky
posts, follows, profile edits or private messages.

This app's sessions and keys are stored by the SDK in the browser's IndexedDB.
Drafts exist only in tab memory. The app works independently of the hosted MCP.
This app cannot centrally invalidate every browser session; the account
provider controls its grants.

Using the optional MCP sends requests to the hosted service and stores its
sign-in state there. Chat-publishing drafts are held in server memory and lost
on restart. Their IDs expire after ten minutes; expired content can remain
until cleanup.

`profile_revoke_publishing` removes chat-publishing permission for the current
connection while keeping it signed in for reads, drafts and browser-confirmed
updates. `profile_sign_out` ends the account's access across that
server's clients, removes its stored account/browser sessions and pending
confirmations, and attempts revocation at the account provider. It reports if
remote revocation fails. Signing out of this app or removing an agent's MCP
configuration does not perform that server-side sign-out.
Unbound client registrations and a sign-out timestamp remain for access
control; sign-out is not deletion of every server record about the account.

The app requests records without a persistent application cache, so a refresh
reads the current source. Other services may retain copies of public records.
The privacy page lists the third-party requests this browser makes.

`src/analytics.js` sends page views and four steps to the ItFtI project in
PostHog (US), for this app and the landing site. It runs only on `app.itfti.org`
and `itfti.org`, never on previews or localhost, and stays off when the browser
sends Do Not Track or Global Privacy Control. Pages are sent by type, such as
`/profile/:profile`, and only the properties listed in `SENT` leave the browser.
To collect anything else, get the privacy page and footer wording approved first.

Untrusted text is rendered as text nodes. Links must use HTTPS without embedded
credentials. Public response bodies and SDK fetch responses are bounded to
512 KiB and 15 seconds. Records are capped at 48,000 JSON characters before
Lexicon validation. These are app admission bounds, not protocol-wide limits.

### Dependency advisory

The pinned official OAuth SDK and Lexicon validator depend on Zod 3. npm audit
reports [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5),
an oversized-array validation resource-exhaustion issue. The advisory's patched
release is Zod 4.6.6; the SDK requires Zod 3. A forced major-version override
has not been applied.

On 2026-11-17, the operator temporarily accepted the residual browser-tab
resource-exhaustion risk for the initial own-profile launch, with the existing
response and record limits. On 2026-11-21, after adding a guard that refuses
JSON lists over 1,000 items, the operator extended it to an open launch. The audit still reports 15 high package entries
from this one advisory. See the [assessment and scoped exception](../docs/reviews/impact-profiles/security-assessment.md).
Website #23 stays open for a compatible upstream fix.

## Count published profiles

```sh
npm run published
npm run published -- --json
```

The script asks an ATProto relay which accounts hold an `org.itfti.profile`
record, then reads each record from its own account to confirm it. It prints
the count, handles and profile links. It uses only public data and needs no
sign-in. Use `--relay <url>` to ask a different relay.

Behind an HTTPS proxy, Node 22 needs `NODE_USE_ENV_PROXY=1` to use it.

## Licence and conduct

The original app package is [MIT licensed](LICENSE). This covers its code and
associated documentation. Profile records, personal data, linked reports, the
root landing site and the pre-existing seal asset keep their own rights.
Dependencies and fonts retain their existing licences.

The [Code of Conduct](CODE_OF_CONDUCT.md) covers app collaboration and hosted
participation. The app footer links it, the distributed app licence and the
required Netlify acknowledgement.

## Host separately on Netlify

The existing app host is a separate Netlify site, `itfti-app`. No site or DNS
record is provisioned by this code. For a new host:

1. Verify the intended Netlify account, site, costs and domain control.
   If using its Open Source plan, confirm that this hosted app qualifies under
   the [plan policy](https://www.netlify.com/legal/open-source-policy/).
   Licence, conduct and attribution requirements are included; provider
   acceptance is a separate check.
2. Create/select a separate site using this repository and `app/netlify.toml`.
   It sets base directory `app` and publishes `app/dist`. Leave the existing
   landing site's root configuration and domain untouched.
3. For production, build with `ITF_APP_ORIGIN=https://app.itfti.org`. This is
   a public origin, not a secret. Deploy previews use `DEPLOY_PRIME_URL` when
   Netlify sets `CONTEXT=deploy-preview`; other preview hosts need an explicit
   exact `ITF_APP_ORIGIN`. Rebuild when it changes.
4. Configure `app.itfti.org` and its certificate. Current project context says
   Cloudflare DNS should be DNS-only so Netlify owns TLS.
5. Verify that OAuth metadata and the callback share the exact origin, metadata
   returns JSON, deep links return the app, and the security headers apply.
   A different host is refused for sign-in.
6. Verify control of `itfti.org` before adopting `org.itfti.profile`.
   The app bundles its schemas for validation. They're also published on the
   network (#155, decided 2026-12-13): see [Publishing the lexicons](#publishing-the-lexicons).
7. Follow [OPERATIONS.md](OPERATIONS.md) for takedown requests and hiding a
   profile. `src/moderation.js` provides host-level suppression by DID; it
   cannot change a user's source record.
8. With permission for a real account write, test OAuth, the approved record's
   write/read, signed-out viewing, an edit and deletion. Do not use a person's
   published profile as a disposable fixture.

Public project, theory, and profile URLs return the app's HTML with a share
preview based on the public record. The Netlify function reads the source
account without signing in. It uses the same host-level takedown list as the
app and serves a generic preview when a public record is unavailable. The
function does not cache the rendered HTML. The browser still loads the page
and its data through the app.
The seal is reused from the landing site. Fonts are bundled locally, with
their licence files emitted under `/licenses/`.

## Release gates

The original browser-app launch checks are complete in #22. The dependency
exception remains recorded, with the upstream fix tracked in #23. New
publication or deletion checks still need the account owner's approval.
Hosted-MCP coverage is recorded separately in the server verification record.
The broader mentor and community-module work in ItF #7 remains separate.

## Publishing the lexicons

ItF's lexicons are published on the network, as the
[official guide](https://atproto.com/guides/publishing-lexicons) describes:
one `com.atproto.lexicon.schema` record per lexicon, keyed by its NSID, in the
itfti.org account (`did:plc:yxthgv5wnngoxlyebxdnthoe`), which the DNS TXT
record `_lexicon.itfti.org` points at. First published 2026-12-13. Group
hosts need this: a member's PDS grants an app a space type such as
`org.itfti.work` only once it can read the type's schema.

`scripts/publish-lexicons.mjs` lists what goes up (`PUBLISH`): the six
lexicons the app uses, plus `org.itfti.work` from `draft/`. Add a draft there
once an app uses it.

- `npm run lexicons` checks: it reads `_lexicon.itfti.org` and the published
  records, and says for each lexicon whether it's new, unchanged, changed or
  blocked. It writes nothing.
- `npm run lexicons -- --publish --handle itfti.org` publishes, with
  the account's app password in `ITFTI_LEXICON_APP_PASSWORD`. Add
  `--pds <url>` if the account isn't on bsky.social. It refuses an account
  that `_lexicon.itfti.org` doesn't point at.

Once published, a lexicon may only grow: new optional fields, looser limits,
more known values. The script blocks a change that removes a field, adds a
required one, changes a type, tightens a limit or drops an allowed value,
since records already written under the old version would break.

### Publishing a change

The [Lexicons workflow](../.github/workflows/lexicons.yml) does this:

1. Change the lexicon in `lexicons/` (or `lexicons/draft/`). Run
   `npm run lexicons` to see whether it reads `changed` or `blocked`.
2. Open a pull request. The workflow's check job runs the same check and
   fails on a `blocked` change.
3. Merge it. The publish job publishes what changed, then checks that every
   lexicon reads `unchanged`. It can also be started by hand from the
   Actions tab.

The publish job signs in with the itfti.org app password, stored as the
secret `ITFTI_LEXICON_APP_PASSWORD` in the `lexicons` environment, which
only `main` may use. To publish by hand instead, run
`npm run lexicons -- --publish --handle itfti.org` with that password in
`ITFTI_LEXICON_APP_PASSWORD`, from your own terminal.

## Seeding funding from public sources

"Who funds what" (`/funding`) lists funding stated in ItFtI records. Most
projects haven't published theirs yet, so itfti.org also states funding
that public sources report. `data/funding-seed.json` holds the rows. The
first source is *Before the Shape Sets* (Reason Street, 2026-12-04),
Appendix A.

Each project gets an unclaimed page in the itfti.org account, and each award
a funding entry with an evidence link, preferably the original announcement.
Pages and rows say "Not confirmed by the project". A project can claim its
page, then publish its own records.

The rules follow the source: only amounts the source states for that funder
and that project, never a round's total or an estimate, in the original
currency. Rows that don't fit go in the file's `excluded` list with a reason,
so a reviewer sees every source row accounted for.

- `npm run seed:funding` checks every row and says what would change. It
  writes nothing.
- The [Funding seed workflow](../.github/workflows/funding-seed.yml) runs
  the check on pull requests that touch the file, and publishes on merge to
  main with the itfti.org app password.

Record keys come from each row's project, funder, programme and year, so
editing a row updates its record, and changing any of those four makes a new
one. The script never deletes. It lists records in the account that the file
no longer has, for removing by hand.

