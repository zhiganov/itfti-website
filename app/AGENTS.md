# Profile app guidance

## ATProto requirements

Separate domain control and the chosen NSID from network Lexicon publication.
ATProto recommends publishing Lexicons on the network; it does not require that
step for every application record. This app bundles its schema for validation.
Verify the actual PDS write/read behavior before claiming interoperability.

Network publication was chosen and done on 2026-12-13 (#155): the itfti.org
account (`did:plc:yxthgv5wnngoxlyebxdnthoe`), which `_lexicon.itfti.org`
points at, holds the lexicons listed in `scripts/publish-lexicons.mjs`.
Publish only with that script, which refuses breaking changes. The
Lexicons workflow runs it on merge to main (README, "Publishing a change").
The app password, the `lexicons` environment and its secret, and any DNS
change are Artem's steps, not an agent's.

Source: https://atproto.com/guides/publishing-lexicons

## Funding seed

`data/funding-seed.json` is published as itfti.org on merge (README,
"Seeding funding from public sources"). Add a row only from a public source,
with an evidence link and the source's page and quote. Never estimate an
amount or use a round's total as one funder's amount. Never add a row from
private material or someone's say-so.

## OAuth lifecycle

The pinned SDK cleans up an old session during a successful OAuth callback,
then stores and announces its replacement. Do not treat that cleanup event as
revocation of the newly returned login. Track the affected account and event
order; genuine later deletion and explicit sign-out must still invalidate it.
Keep a regression using the pinned SDK's actual callback with synthetic stores,
not just an authentication mock that immediately returns a session.
