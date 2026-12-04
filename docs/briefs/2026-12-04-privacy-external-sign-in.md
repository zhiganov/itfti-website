# Brief: privacy page section for sign-in to other services

**For:** an agent working in this repository.

## Why

itfti-server can now sign people in to other MCP services, starting with
Funding to Impact's discovery service ([itfti-server#24](https://github.com/zhiganov/itfti-server/pull/24),
merged, off until its `EXTERNAL_MCP_` variables are set). The app's privacy
page (`/privacy`, the `privacy()` function in `app/src/main.js`) covers the
hosted profile MCP but not this. Add a section before the feature is turned on.

## Work

1. In `privacy()`, add this section after the "If you connect an agent" section:

   - **Heading (h2):** If you sign in to another service through ItFtI
   - **Paragraph:** Some services, such as Funding to Impact's discovery service, can use your ItFtI sign-in to learn who you are. When you approve it, mcp.itfti.org confirms your account identifier (DID) to that service. It shares nothing else. That sign-in gives no permission to publish or change your profile, and no Bluesky session is kept for it.
   - **Paragraph:** mcp.itfti.org stores, for each connected client, which service it signed you in to and a hash of its refresh token, encrypted. Its logs can include your DID and the client ID. The other service's own privacy notice covers what it does with your DID.
   - **Paragraph:** profile_sign_out also ends these sign-ins. Access the other service already received can last up to 30 minutes.

2. Keep the page's existing style: `el('h2', ...)` and `el('p', ...)`.

## Check

- `cd app && npm test && npm run build` pass.
- The browser suite passes (`npx playwright test --trace off`). Its policy-page
  test may assert headings; update it if so.
- Open `/privacy` at 390px and 1280px wide: no sideways scroll.

## Rules

- New branch from the latest `main`, open a pull request, don't merge. Say in
  the PR that it should merge when the `EXTERNAL_MCP_` variables are set on
  itfti-server, not before.
- Copy changes only as written above. No em dashes.
