# itfti-website

Landing site for itfti.org, joining two projects:

- [Impact to Funding](https://github.com/zhiganov/impact-to-funding): an agent skill that helps people put their work towards real problems, understand what difference it makes and find support to keep going.
- Funding to Impact: its funder-side sibling.

The site is built with Astro and deployed to Netlify at itfti.org. Run `npm run build` for the static production build.

Run `npm run test:share-cards` to build the marketing pages and check their link
preview tags and PNGs. Page copy for the images lives in
[`src/data/site-share-cards.mjs`](src/data/site-share-cards.mjs). The app uses the
same renderer for its fallback image and for cards drawn from public records.

## Website changelog

The changelog at `/changelog` is written by hand, for builders and funders, not
generated from commits or pull request titles. It covers the product: the app,
the ItF plugins and the MCP servers. The landing site (itfti.org's own pages)
is a marketing asset and gets no entries (Artem, 2026-12-19).

- **The entry ships with the change.** A pull request that changes something
  people can see in the product adds an entry at the top of
  [`src/data/changelog.json`](src/data/changelog.json): the live date
  (`YYYY-MM-DD`), a short title, a plain summary of what changed for readers,
  and a `link` (`href` and `label`). Link to the live feature where there is
  one; otherwise link the pull request, which the page labels "Pull request #N"
  by itself. Entry wording is approved by Artem with the rest of the PR's copy.
- **A check reminds you.** The "Changelog entry" workflow fails a pull request
  that changes the app (`app/src/`, `app/public/`, `app/netlify/` or
  `app/index.html`) without touching `changelog.json`. Refactors, tests and
  fixes people won't notice take the `no-changelog` label instead.
- **Other repositories.** When an Impact to Funding release (the plugins)
  or an `itfti-server` change (the MCP servers) is visible to users, add an
  entry here too, linking
  that repository's pull request or release. Skill release notes stay in the
  [Impact to Funding repository](https://github.com/zhiganov/impact-to-funding/releases).

## Public formats

- `/fti/format` and `/fti/publish`: the funder file format and publishing guide.
- `/fti/needs` and `/fti/needs/publish`: organisation-owned needs and budgets, with a public schema and six fictional examples.

The needs spec, schema, publisher guide and fictional examples are CC0 1.0. This publication does not include the private MCP implementation or supply a hosted needs catalogue.

## Profile app

`app/` is an independently built ATProto profile app. It uses Bluesky identity
details and stores impact content in the author's account. See
[website #22](https://github.com/zhiganov/itfti-website/issues/22) for current
hosting and real-account verification, and [app/README.md](app/README.md)
for development, the dependency advisory and the separate hosting gates.

An optional [hosted profile MCP](https://github.com/zhiganov/itfti-server) runs
at `https://mcp.itfti.org/mcp`, separately from the landing site and profile
app. It keeps a public profile index and encrypted sign-in sessions. Browser
confirmation is the default. People can opt in to approving text-only publications, edits and removals in
chat, delegating that authority to the client. New theory-of-change diagrams
always need the browser. The [client setup guide](https://github.com/zhiganov/impact-to-funding/blob/main/docs/hosted-profile-mcp.md)
explains the connection and its verification limits.

## Logo

`logo/itfti-seal.jpg` is the chosen mark: a red seal stamp whose letters I, t, F, t, I form the walls of a maze, with an entrance at the bottom and an exit at the top. The maze stands for the search for support, where many projects get lost before they find their way to funding. It is an AI-generated draft. `logo/itfti-seal.svg` is a Potrace trace of it, and `logo/itfti-seal-2048.png` a large PNG render.

`logo-drafts/` holds the exploration rounds that led to it, each with its prompts and generator script.
