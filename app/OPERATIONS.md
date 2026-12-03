# Takedowns and hidden profiles

## Who handles requests

The Citizen Infra maintainer reads hello@citizeninfra.org and decides takedown
requests for app.itfti.org and the hosted profile MCP at mcp.itfti.org. They
reply to the sender within 5 working days.

## What can be done

The operator can hide a profile on app.itfti.org and from the hosted service's
index, API and public MCP read tools. Hiding does not change the record in the
person's account. Only the account owner can edit or unpublish that source
record. Copies elsewhere stay where they are.

## Steps

1. Confirm the request names a profile URL or DID and the affected surface.
   Ask for what is missing. Never ask for credentials or a confirmation link.
2. Read the public profile and any linked report. Don't ask for private evidence.
3. Decide:
   - **Hide** if the profile breaks the [Code of Conduct](CODE_OF_CONDUCT.md),
     exposes someone's private details or impersonates someone. Also hide it if
     the account owner asks and can't unpublish themselves.
   - **Leave it up** if the complaint is a disagreement about the author's
     claims. Point the sender to the author, since ItFtI doesn't certify claims.
4. To hide:
   - Add the profile's DID to `src/moderation.js` here. After the approved merge
     and app deployment, check that its page reads "This profile is unavailable
     on ItFtI".
   - In [itfti-server](https://github.com/zhiganov/itfti-server), run
     `node scripts/sync-rules.mjs <full website commit SHA>` to copy the approved
     rules and record their source. Do not edit the server's vendored rules by hand.
   - Run the server tests and review its diff. After the approved merge, verify
     that the active Railway production deployment matches the approved server
     commit. Check the current GitHub source, revision pin and auto-deploy
     settings before deciding whether a manual deployment is needed.
   - Check that the server's list/search results omit the DID,
     `/api/profiles/<DID>` returns 404 and `profile_get` returns no profile.
     Check the app and hosted service separately; one deployment covers only
     its own surface.
5. Tell the sender, and the account owner where appropriate, what was done.
6. Keep the request and decision in the inbox. Don't put the sender's details
   or reasons in the repo or an issue.

## Undoing a hide

Remove the DID from `src/moderation.js`, then repeat the rule-sync and approved
deployment steps for both repositories. Check the current source record before
expecting it to appear again; unhiding does not recreate an unpublished record.

## Limits

The hidden list is in a public repo, so anyone can see which profile IDs are
hidden. The commit message shouldn't say why.

Hiding needs code delivery and deployment on both surfaces, so it is not
instant. A previously saved public record may remain in the server's storage
even while reads are suppressed. See the server's
[hiding and storage notes](https://github.com/zhiganov/itfti-server#hiding-a-profile).
Hiding does not erase provider logs, backups or third-party copies.

For abuse in the account itself, also report it to the account's host, for
example through Bluesky's reporting tools.
