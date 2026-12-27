# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

This repository has two static web frontends. The Astro site runs at
`itfti.org`; the independently built Vite app in `app/` runs at
`app.itfti.org`. Both use Netlify. DNS is on Cloudflare; keep the site records
DNS-only so Netlify owns TLS.

The optional profile MCP and public index run separately at `mcp.itfti.org`,
on Railway. Their AGPL-3.0 implementation lives in `zhiganov/itfti-server`.

## Users

Builders and funders have equal standing (confirmed by Artem, 2026-11-10).
Organisations requesting help are an additional publisher role:

- **Builders:** individuals, small teams and early projects, not mature institutions that apply for big grants: developers, maintainers and independent builders who already use an AI assistant, in a chat app or a coding agent, plus community organisers and facilitators. Their job: find where their skills could be useful, develop shared work, learn what difference it makes, and explain what would help it continue. Many projects stall before they work out how to reach funding.
- **Funders:** grant programmes and funders who want fewer unsuitable applications and clearer communication of what they support.
- **Organisations requesting help:** a distinct role publishing practical needs and budgets for skilled contributions. The public needs spec, schema, guide and fictional examples use CC0. Paid and pro bono paths stay distinct; an organisation may also be a funder in a separate context.

## Product Purpose

ItFtI joins two projects by Artem Zhiganov:

- **Impact to Funding (ItF):** an open-source skill for your AI agent (Codex CLI, Claude Code, OpenCode). It helps people explore where their skills could be useful, develop shared work, learn what difference the work makes, and explain what would help it continue. Start from your situation; no theory of change, project, evidence or fundraising goal is needed. Repo: https://github.com/zhiganov/impact-to-funding
- **Funding to Impact (FtI):** publication formats plus the private `fti-discovery` MCP server. Funders publish their priorities, eligibility, support, availability, process, evidence expectations and freshness in `fti-manifest.json` (draft 0.1), before anyone spends time applying. Inspired by llms.txt; each funding opportunity is a CommonGrants record inside the file. Organisations requesting help use the separate needs format for skilled contributions and budgets. The goal is funder adoption (Artem, 2026-11-11).

The site explains both halves and how they meet: builders describe their work and support needs; funders describe what they support; organisations requesting help publish practical contributions they need and any available budgets.

## Positioning

One loop from both ends. ItF works from the builder's side (impact → funding); FtI works from the funder's side (funding → impact). The name ItFtI is the two joined.

ItF is a tool for builders, not for mature institutions with grant applications to write. Only a small part of its audience uses Claude Code, Codex or OpenCode, so plugins and marketplace listings in the Claude apps and ChatGPT are the more accessible way in (Artem, 2026-12-14). ItF comes with playbooks for each job. It shows a project's theory of change as a diagram. Builders form guilds, and later groups, on ATProto, and keep their records in their own accounts. It is open source.

**Positioning line** (Artem, 2026-12-19): what ItFtI builds is "a public graph of theories, evidence and funding in people's own accounts". Use "graph" for technical readers (llms.txt, /how-it-works, ATProto and developer writing): "a public graph of theories of change, evidence and funding, in people's own accounts". For general readers (the homepage, the ItF and FtI pages), where "graph" can read as a chart, use "record", in the words approved on 2026-12-20: "A record anyone can check of who did what, why it matters and who backs it. It lives in its owners' own accounts, so no app owns it, ours included." Owners are people, projects and guilds; the section above it on the homepage, "What you can publish", says which account holds each, and that Atmosphere groups let several people run a project or guild. It carries an idea from *Before the Shape Sets* (Reason Street, 2026-12-04, p60): the field needs "a verifiable public record of who said what, who vouches for whom and what a community has decided, kept somewhere the interface does not own". Don't quote the report or say nobody else builds this; add "what groups decided" only once that ships (itfti-website#230). Reuse these instead of inventing new phrasing.

## Operating Context

- ItF is installed into the agent the person already uses. The Claude Code plugin is invoked with `/itf:impact-to-funding`; skill-folder installs use `$impact-to-funding` in Codex and `@impact-to-funding` in OpenCode. Installation guide: `docs/install.md` in the ItF repo.
- ItF releases are prereleases; updates are announced on its GitHub releases page.
- Funders can contact the project through the Netlify form on `/fti` and `/fti/publish#contact`, or by email at `hello@citizeninfra.org`. End-to-end form submission and email delivery remain unverified; [website #6](https://github.com/zhiganov/itfti-website/issues/6) tracks the test.
- People read public impact profiles without signing in. Authors use an existing Bluesky handle or ATProto DID to edit their own record. The app can hand someone to Bluesky account creation; ItFtI does not operate that account provider.
- Most builders will create a Bluesky account for the first time to publish a profile. The home page's "Why a Bluesky account?" section explains what that gets them, as jobs, and that the skill and reading profiles need no account. Keep its claims to what ATProto and the app actually do.

## Capabilities and Constraints

- **ItF is experimental; its latest release is v0.10.0.** It offers conversation, optional templates, reference material and optional local tools. It does not find collaborators, provide funding or certify impact. Its usefulness and its effect on raising money have not been tested. The site must not claim otherwise.
- **Chat apps are early (Artem, 2026-12-14).** ItF's coding-agent installs are the tested route.
  - **Claude:** adding the `zhiganov/impact-to-funding` marketplace in Claude.ai lists `itf`, `itf-profile` and the entry plugins. Publishing a profile through `itf-profile`'s bundled connector works in chat. Playbooks in chat are still under test, because skills don't start reliably on their own ([ItF #175](https://github.com/zhiganov/impact-to-funding/issues/175)). The site may call Claude "early", give its steps, and say exactly that.
  - **ChatGPT:** a plugin built from `tools/openai-plugin` imports as a personal copy and is being tested ([#176](https://github.com/zhiganov/impact-to-funding/issues/176)). It isn't published, so the site may only call it "coming".
  - The hosted connector for the library and guidance is open work ([#96](https://github.com/zhiganov/impact-to-funding/issues/96)).
- **Profiles and conversational mentor support are live.** Real-account profile publication, editing, unpublishing and republishing were verified on 26 November 2026 ([website #22](https://github.com/zhiganov/itfti-website/issues/22)). ItF helps people find mentors and draft a request they send themselves. Guild pages are live: an account publishes a guild and the projects it supports, and project pages show who supports them. Groups with several members live on the Club's group host. On a project page a group holds, its members read, add and remove shared work that only members see ([website #157](https://github.com/zhiganov/itfti-website/pull/157)); Artem confirmed on 2026-12-15 that this is shipped. A shared mentor pool, guild views in community dashboards and matchmaking between organisations' needs and builders remain planned. The site's Together section may describe them with that status.
- **FtI is at draft 0.1.** The funding format, schemas, publishing guide and fictional examples are public under CC0. Validator and MCP server code stay private. The local `fti-discovery` MCP server exposes four funding tools (`find_funders`, `search_opportunities`, `get_entry`, `registry_info`); enabling a separate needs snapshot adds three needs tools (`search_needs`, `get_need`, `needs_registry_info`). All are read-only and have fictional-data checks. An experimental local import adapter has been checked against source profiles; maintained live acquisition and current-call interpretation remain unimplemented. The installed catalogue remains fictional. A hosted discovery MCP also runs; public copy says what it does, not who can use it or on what terms. No funder has adopted the format yet. Describe FtI by what it does: an MCP that helps builders and their agents find funding that fits, and a format funders can publish. Never describe it as just an idea (Artem, 2026-11-11), never claim adoption, and never call it a format "looking for its first funders" (Artem, 2026-12-15).
- **ItF has an optional local MCP server** over its reference library: `search_references`, `get_reference`, `library_info`; Node.js 22+. Three ways to set it up: the Claude Code plugin bundles it (from v0.6.0; checked on macOS and Windows), `itf setup` registers it for OpenCode V2 project scope or Claude Code local scope (macOS and Linux only), or by hand.
- **Agent-specific installation:** the site's Claude Code instructions use the plugin, which bundles the skill and local library MCP. Codex and OpenCode instructions use the skills CLI, with a pinned-release clone as the fallback. Installed copies can lag the source; do not imply that a source change updates them.
- **Organisation-needs publication:** a separate draft JSON format supports requester-owned needs and budgets. Local validation and discovery have fictional-data checks. The needs publication format is public under CC0; the MCP implementation stays private. Publishing a file does not automatically add it to a catalogue.
- ItF code is MIT; ItF's original written content is CC BY-SA 4.0.
- **Personal impact-profile app:** `app/` is an independently built browser
  implementation of public profile viewing and OAuth-based authoring. It reads
  public Bluesky identity details and writes impact content to the author's PDS.
  It is live at `app.itfti.org`. Local JSON import prepares a draft for the
  person's review; importing or signing in does not publish it. Writes check the
  source revision and read the saved public record back. A scoped open-launch
  exception for the upstream dependency advisory is recorded in
  `docs/reviews/impact-profiles/security-assessment.md`; website #23 tracks a
  compatible fix.
- **Hosted profile MCP:** the optional service at `https://mcp.itfti.org/mcp`
  needs sign-in for every call, reads included (itfti-server#85), and exposes
  tools for reads and search, drafting, browser-confirmed
  publication/removal, opt-in chat publishing, connection-only publishing
  revocation and account-wide sign-out. Browser confirmation is the default. A person
  can opt in at sign-in to approving text-only publications, edits and removals
  in chat, which delegates that authority to the client; the client must obtain
  approval of each exact change. New theory-of-change diagrams always need the
  browser. The server keeps an index and sign-in sessions; the source profile
  stays in its author's PDS. The planned hosted library/guidance connector stays
  separate from this profile service.
- **Monitoring:** Netlify uses hosting logs for page views and referral sources.
  Its Real User Monitoring script measures loading, responsiveness and layout
  stability. PostHog counts page views on both sites and four steps in the app
  (editor opened, sign-in started, sign-in finished, published), without
  cookies, recordings, names, handles or draft text; `app/src/analytics.js`
  lists every property sent. All three are disclosed in the site footer and app
  privacy page. None uses cookies.
  Requests to mcp.itfti.org are traced in Axiom (EU), without account names or
  content; `src/telemetry.js` in itfti-server lists what is sent, and the app
  privacy page discloses it.

## Brand Commitments

- Name: **ItFtI** (I-t-F-t-I). Domain: itfti.org.
- Logo: `logo/itfti-seal.svg` (and `logo/itfti-seal-2048.png`): a hand-stamped red seal whose letters I, t, F, t, I form the walls of a maze, with an entrance at the bottom and an exit at the top. Ink red `#890405`. Binding style reference for the site (Artem, 2026-11-10).
- The maze is the metaphor: the search for support is a maze, and many projects get lost before they find their way to funding.
- Voice: short, plain sentences; state limits honestly; no hype.
- **Work and impact** (Artem, 2026-12-15). Work is what someone did: activities and outputs. Impact is the change that work caused, and a claim of impact needs evidence of that change. Public copy says "impact" only for change backed by evidence. Names for where people describe the change they aim for or claim, such as impact profile and areas of impact, are fine; a label must not present an output, record or link as the impact itself. Records and evidence on ItFtI are "about your work"; ItFtI does not certify impact.
- Features: describe each one by the job it gets done for the person, in line with jobs-to-be-done (Artem, 2026-12-04). Name it as a job ("Ask for support", not "Support briefs"), then say when someone needs it and what they get. Benefits stay within what's verified: say what ItF produces, not outcomes like winning funding.
- Playbooks: ItF's playbooks are among its most important features. The ItF page should describe every one (Artem, 2026-12-04).
- The shared footer includes Citizen Infrastructure Builders Club (CIBC), its [website](https://citizeninfra.org/) and an invitation to [support the club on Open Collective](https://opencollective.com/citizen-infra), without a personal byline. This is club support, not a claimed dedicated ItFtI fund or a service-payment arrangement.

## Evidence on Hand

- [Repository README](README.md), [app README](app/README.md) and the ItF
  installation guide describe the current product surfaces and install routes.
- [Website #22](https://github.com/zhiganov/itfti-website/issues/22) records the
  real-account profile cycle. That is technical verification, not evidence of
  usefulness or fundraising outcomes.
- [The hosted profile guide](https://github.com/zhiganov/impact-to-funding/blob/main/docs/hosted-profile-mcp.md)
  records setup, consent, storage and the remaining live-client/lifecycle gaps.
- Format examples and homepage exhibits are fictional. They are not evidence
  about real people. No testimonials, user-outcome metrics or funder-adoption
  evidence is supplied here; do not invent any.

## Product Principles

1. Honest about status: experimental and draft work is labelled as such, everywhere.
2. Start from the person's situation, not a funding goal.
3. Both sides of the loop get equal standing.
4. Reuse existing standards before inventing new ones.
5. No action without the person's say-so.

**Naming (Artem, 2026-12-15):** call ItF a **plugin** in general copy: "a plugin for the AI assistant you already use". Claude's and OpenAI's directories both list plugins, and OpenAI's plugins bundle skills and apps. Install steps keep each app's own word (skill for the Codex and OpenCode skills CLI, connector for chat apps).
