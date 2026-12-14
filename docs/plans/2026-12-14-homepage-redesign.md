# Homepage redesign: brief and copy draft (2026-12-14)

Status: brief and copy approved by Artem on 2026-12-14, including the Claude row as corrected against #175. Shaped with `impeccable shape`.

## Brief

1. **Job and audience.** Builders (individuals, small teams, early projects) arriving from a link or a post. Most use a chat app, not a terminal. The page persuades. Funders are its second half.
2. **Outcome.** A builder picks their app and opens its steps. Product truth: playbooks for each job, a theory of change drawn as a diagram, records in your own ATProto account, guilds, open source, and records other ATProto apps can add to.
3. **Direction.** Stays in "The Seal Walked" (DESIGN.md): seal red on paper, slab heads, solid rule = live, dashed rule = planned. Order:
   - Hero: the seal, builder-first copy, one main action "Use ItF in your app", a text link for funders.
   - Use ItF in your app: one choice per app, each opening its own steps; status from one list.
   - What it helps you do: the playbooks.
   - Exhibit: a fictional project page with its theory-of-change diagram, a supporting guild and a Hypercerts item under "What others say", labelled fictional.
   - Together: profiles, projects, guilds, mentors (live); groups, matchmaking (planned).
   - Your data, open to other apps: what you own, and what other apps add.
   - Funding to Impact: its own section and call to action; "How the two meet" folds into it.
4. **Scope.** Homepage only (`src/pages/index.astro` and its components). `/itf`, `/fti` and the app are untouched except links. Anti-goals: institution or grant-writing tone; claiming chat apps fully work; calling Hypercerts a partner or saying ItFtI is built on it (no relationship yet, Artem 2026-12-14); cards, gradients; the December layer.
5. **States.** App status comes from one list, so a label can change without a redesign. The version comes from one source. The app picker works without JavaScript.
6. **Layout.** Tabs for apps on desktop, a stacked list on phones, on the 12-column grid.
7. **Open decisions.** ChatGPT steps wait for the ChatGPT test (#176). The exhibit needs a fictional project rendered from test fixtures, not a real published record. Letter-nav labels (proposed below). PRODUCT.md's chat-app line was updated to match the approved Claude row.

## Copy draft

### Hero
- H1 (kept): **Find the way from impact to funding.**
- Lede: ItF is a set of playbooks for the AI assistant you already use. It helps you work out where your skills are useful, show what difference your work makes, and ask for the support to keep going.
- Main action: **Use ItF in your app**
- Text link: Funders: publish with FtI
- Note: Free and open source. Experimental.

### The maze (kept)
Builders lose time on vague funding pages. Funders read applications that were never a fit.

### Use ItF in your app
- Tag: For builders. Experimental, v0.10.0.
- Lead: Pick the app you already use.
- Claude Code, Codex, OpenCode (solid): today's install steps, unchanged.
- Claude (dashed, "Early"): Add ItF's marketplace in Claude's settings and turn on ItF and ItF Profile. Publishing your profile from a chat works. The playbooks are still being tested in chat: pick one from the / menu rather than expecting Claude to start it.
  - Steps: Customize → Plugins → Add marketplace → `zhiganov/impact-to-funding`. Turn on ItF and ItF Profile. Before asking for a change, finish sign-in on ItF Profile's Connectors tab.
  - Evidence: impact-to-funding#175 (results and correction, 2026-12-14). Drop "Early" once the explicit-pick check there passes.
- ChatGPT (dashed, "Coming"): The plugin is built and being tested. Steps will follow here.

### What it helps you do
Today's list, with one change:
- Explain your impact: a theory of change, from scratch or from records you have, drawn as a diagram on your project page.

### Exhibit
Caption: A fictional project page at app.itfti.org.

### Together
- Tag: Built on ATProto. Your records stay in your own account.
- Profiles (solid): Your impact profile, in your own account. Publishing, editing and removal are tested in the app.
- Projects (solid): A page for each project, with its theory of change, funding and who it involves.
- Guilds (solid): A guild publishes the projects it supports; their pages show who supports them.
- Mentors (solid): ItF helps you find mentors, including people you don't know yet, and draft a request you send. A shared pool is planned.
- Groups (dashed): Projects with several members. Being tested.
- Matchmaking (dashed): Organisations post needs; builders find work. Format public, matching planned. Needs format.

### Your data, open to other apps (replaces "Why a Bluesky account?")
- Tag: Only to publish. Using ItF and reading pages need no account.
- Big line: Your record should outlast this project, and other apps can add to it.
- You own it:
  - Keep your record: it's saved in your own account, not an ItFtI database. If ItFtI stopped, it would still be there.
  - Take it with you: move to another provider and keep your identity.
  - Sign in with what you have: ItFtI never sees your password, and can only change its own records, never your posts.
- Other apps can add to it:
  - Hypercerts (solid): When people publish an evaluation, evidence or an acknowledgement of your project in a Hypercerts app, your project page shows it, linked to the original. ItFtI reads Hypercerts' open records; it doesn't rank or endorse them.
  - Bluesky (solid): ItF can use your public posts as signs of your work, when you point it at them.
  - Tangled and other ATProto apps (dashed): code contributions and records from other apps could feed in the same way. Not built yet.
- Action: Create an account (kept), with the Bluesky sign-up sentence kept.

### Funding to Impact
- Tag (kept): For funders. Draft 0.1, looking for its first funders.
- Big line (kept): Can I tell whether this funder supports work like mine, before I apply?
- New lead: ItF works from the builder's side. FtI works from the funder's: a funder says what it supports, for whom, how much and by when.
- Then today's paragraph, snippet and two actions.

### Letter nav (proposed)
I Home · t Use ItF · F Together · t Your data · I Funders
