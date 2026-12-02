# Hosted profile launch documentation review

**Status:** all six findings below were addressed in the local drafts. The
initial review is preserved here; the resolution and checks follow it.

The drafts correctly keep the MCP optional, separate the browser app and local library from the hosted service, and require browser confirmation for writes. The following wording changes would make the privacy and launch claims precise.

1. **Public indexing is independent of MCP activation.** The placement under “If you use the hosted profile MCP” (`itfti-website/app/src/main.js:497–499`) can imply that connecting or signing in opts a profile into the index. `impact-to-funding/docs/hosted-profile-mcp.md:148–153` and `PRIVACY.md:13` leave that distinction implicit. Add: “The hosted service discovers eligible published profiles from ATProto even if their authors never connect an agent. Anyone can list and search the index without signing in.” In the tool table (`docs/hosted-profile-mcp.md:109–110`), say that `profile_get` reads the PDS directly; `profile_search` and `/api/profiles` use the index. Evidence: `itfti-server/src/index.js:78–89`, `src/index/routes.js:4–29`, `src/mcp/tools.js:53–83`.
2. **Separate hiding, source deletion and index removal.** `itfti-website/app/src/main.js:507,510` should say that hiding stops display on ItFtI and a stored copy can still remain, as `app/OPERATIONS.md:56–60` already explains. Deletion from the browser app reaches the index through network updates; a successful hosted confirmation that reads back the record’s absence removes the index entry directly. In `impact-to-funding/docs/hosted-profile-mcp.md:139–142`, add that distinction and keep the limit on independent copies. Evidence: `itfti-server/src/confirm/routes.js:126–146`, `src/index/jetstream.js:20–40`, `src/index/profileIndex.js:54–69`.
3. **Approval gates the PDS write; draft data travels earlier.** In `itfti-website/app/src/main.js:499–500` and `impact-to-funding/docs/hosted-profile-mcp.md:146–157`, spell out that preparation sends proposed content to the service and requesting publication stores a pending candidate before anyone confirms. The link expires after 10 minutes; expired candidates can remain in encrypted storage until cleanup. Also say that a client can register before account sign-in and that the hosted confirmation browser has its own cookie/session. Evidence: `itfti-server/src/mcp/tools.js:124–165`, `src/confirm/pending.js:3–39`, `src/auth/mcpOauth.js:376–402`, `src/auth/index.js:346–360`.
4. **Explain account switching and what sign-out retains.** In `impact-to-funding/docs/hosted-profile-mcp.md:29–37,161–170`, say to use the existing connection’s name in commands. An already-bound registration refuses another account; for an intentional switch, `profile_sign_out` on the old account unbinds it and invalidates that account’s tokens across clients. Clarify that the server keeps the unbound registration and a sign-out timestamp even after deleting the sessions and pending writes. Signing out of the static app or ending only the hosted confirmation browser session does not revoke agent access. Evidence: `itfti-server/src/auth/mcpOauth.js:215–244,526–534`, `src/auth/clients.js:62–70`, `src/auth/index.js:201–219,368–372`.
5. **Avoid implying the MCP is the default editor.** Change `impact-to-funding/mcp/README.md:111` from “Profile editing uses” to “For optional agent-based profile editing, see …”. The browser editor and JSON handoff remain available. The install guide (`docs/install.md:150–161`) and handoff (`references/profile-draft-handoff.md:58–69`) already make the separate opt-in clear.
6. **Tie live claims to the deployed revision that was exercised.** `itfti-website/app/README.md:113–116`, `impact-to-funding/docs/hosted-profile-mcp.md:14–25` and `docs/issue-168-hosted-profile-mcp-draft.md:24–47` group evidence from two revisions. State that `9b24501` covered timestamp-only confirmed updates, restart persistence, wrong-account refusal and the anonymous limit. On `822469a`, the 15 HTTPS checks passed and OpenCode 2.4.3 reused its OAuth binding for read and preparation; nothing was published or removed on that revision during verification. Both sets of results are in `itfti-server/docs/verification-2026-12-02.md:6–26,35–77`.

**Scope and checks.** Local source/document review only. `git branch --show-current`, `git rev-parse HEAD`, `git status --short`, and targeted `git diff` matched the coordinator’s snapshots: website `docs/hosted-profile-launch` at `167295953ef3ec676905e565d3c61f33df6ed08d`, ItF `docs/hosted-profile-launch` at `827527975e6192b9f1a9fa03b90f3e2bf6194ec2`, and server `main` at `b67928a9e66e8007216e9b20dfbc9074d556c3be`. `git diff --name-only 822469a HEAD` in the server showed three documentation files and no runtime changes. `rg` was unavailable (exit 127); targeted reads and the local grep tool covered those lookups. Read the project guidance and used the Herdr Core skill for the coordinator handoff. The review file was absent before creation and is the only file added. No tests or live checks were run. Codex and Claude Code compatibility, new-profile creation, unpublishing, expiry/refresh, and sign-out/revocation remain unverified live through the hosted route.

## Resolution and checks

The coordinator checked the findings against the named server source and
updated the local drafts:

1. The privacy page now separates public indexing from optional agent
   connection. The setup guide and ItF privacy guide say indexing does not
   require the author to connect. The tool table distinguishes direct PDS
   reads from index search.
2. The public text distinguishes source deletion, hosted-confirmation
   read-back, network propagation and host-level hiding. It discloses that a
   hidden record can remain in storage.
3. Draft transfer precedes publication approval. Registration can precede
   account sign-in. Hosted browser cookies and delayed cleanup of expired
   pending actions are disclosed; link expiry is not a deletion deadline.
4. Setup reuses the existing local connection name. Account switching and
   sign-out explain cross-client invalidation, retained registrations and
   the sign-out timestamp, separate from the browser app's session.
5. The library README describes the hosted MCP as an optional route.
6. Live evidence is split between `9b24501` and migrated `822469a`; the
   latter's verification made no account writes.

Local checks passed:

- 38 app unit tests and the app production build.
- 16 ItF package checks, including relative links and runtime/docs boundaries.
- The focused browser policy test: home → footer privacy link, revised
  disclosures, setup link, 1280/390/320 px layouts, scrolling to the contact
  section, 200% zoom, footer links and distributed licence.
- Desktop and both mobile screenshots were inspected at
  `.impeccable/review/hosted-profile-privacy/`. The existing visual system is
  unchanged.

The first app test/build attempt found the locked `tlds` dependency missing
from local `node_modules`. Installing the checked-in dependencies fixed the
setup gap; package files were unchanged.

No account actions, native Codex/Claude connections or remote publication were
performed for this documentation review. Public-text approval and delivery
remain separate from these local checks.
