# Brief: privacy page copy for chat approval

## Why

The app's privacy page ("What publication means" in `app/src/main.js`, around
line 588) describes chat approval as it worked before itfti-server#38. It says
first publication and removal always need the browser, and names the old
consent label "Allow updates in this connection".

Since itfti-server#38 (4 December 2026), the sign-in page offers **Allow this
app to publish or remove text-only ItFtI records**. A connection that ticks it
can publish, edit and remove text-only records (profile, projects, theory
text) after the person approves each exact change in chat. New theory-of-change
diagrams still need the browser. Connections with the earlier updates-only
grant can only edit an existing profile. We decided on 2026-12-10 to keep this
behaviour and fix the words.

## Change

Replace the two paragraphs under "What publication means" with:

1. "Preview and approve the impact content before it is written. Browser
   confirmation is the default for agent writes: you confirm the exact action
   on mcp.itfti.org, signed in as the same account."
2. "At sign-in, Allow this app to publish or remove text-only ItFtI records
   lets that client publish, edit and remove your profile, projects and theory
   text after you approve each exact change in chat. New theory-of-change
   diagrams still need your browser. The client must show the account and the
   exact change and wait for your approval. The server checks the grant, the
   change and the record revision; it relies on the client for the approval
   itself. Some apps run tools without asking unless you change their
   settings, so set this connection's write tools to ask every time. Existing
   connections keep browser confirmation until you opt in."

Keep the other paragraphs as they are.

## Tests

`app/tests/browser/profile.spec.js` line 606 matches the old label. Update it
to match "At sign-in, Allow this app to publish or remove text-only ItFtI
records" and keep the check for "it relies on the client for the approval".
Run the app's unit and browser tests.

## Out of scope

No behaviour change in itfti-server. The docs in ItF, itfti-server and this
repo's READMEs were corrected on 2026-12-10.
