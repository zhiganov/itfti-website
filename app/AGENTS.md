# Profile app guidance

## ATProto requirements

Separate domain control and the chosen NSID from network Lexicon publication.
ATProto recommends publishing Lexicons on the network; it does not require that
step for every application record. This app bundles its schema for validation.
Verify the actual PDS write/read behavior before claiming interoperability.

Network publication was chosen on 2026-12-13 (#155): a schema account that
`_lexicon.itfti.org` points at holds the lexicons listed in
`scripts/publish-lexicons.mjs`. Publish only with that script, which refuses
breaking changes. Creating the account, its app password and the TXT record
are Artem's steps, not an agent's.

Source: https://atproto.com/guides/publishing-lexicons

## OAuth lifecycle

The pinned SDK cleans up an old session during a successful OAuth callback,
then stores and announces its replacement. Do not treat that cleanup event as
revocation of the newly returned login. Track the affected account and event
order; genuine later deletion and explicit sign-out must still invalidate it.
Keep a regression using the pinned SDK's actual callback with synthetic stores,
not just an authentication mock that immediately returns a session.
