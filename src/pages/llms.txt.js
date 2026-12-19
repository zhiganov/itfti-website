import { itfVersion } from '../data/itf-release.mjs';

// A plain-text guide for AI agents, as llmstxt.org describes. Built with the
// site, so the install commands follow the current ItF release.
const body = `# ItFtI

> ItFtI makes purposeful work easier to support. Impact to Funding (ItF) is a plugin for AI assistants that helps builders explain how their work leads to change, and ask for support. Funding to Impact (FtI) helps them find funding that fits, and lets funders publish what they fund and who can apply.

Together, people's records form a public graph of theories of change, evidence and funding, in their own accounts. Records people publish with ItFtI live in their own ATProto accounts (Bluesky or any other ATProto provider), not in an ItFtI database. ItFtI doesn't certify impact or rank projects, and it doesn't contact anyone for you.

## Impact to Funding (for builders)

- [Impact to Funding](https://itfti.org/itf): what the plugin does and how to install it (current release ${itfVersion}).
- [Source and playbooks](https://github.com/zhiganov/impact-to-funding): the plugin, its playbooks (asking for support, reconstructing a theory of change, contributing to an organisation, GitHub sponsorship) and its licences.
- [Release notes](https://github.com/zhiganov/impact-to-funding/releases)

Install in Claude Code:

    claude plugin marketplace add https://github.com/zhiganov/impact-to-funding.git
    claude plugin install itf@impact-to-funding

Then type /itf:impact-to-funding. In Codex or OpenCode, run \`npx skills add zhiganov/impact-to-funding#${itfVersion}\` in your project.

## The app and the hosted MCP

- [How it fits together](https://itfti.org/how-it-works): which parts talk to which, and where your records live.
- [app.itfti.org](https://app.itfti.org): impact profiles, project pages with theories of change and funding, guilds, and funder pages. Pages are public; publishing needs a sign-in with an ATProto account.
- https://mcp.itfti.org/mcp: a remote MCP server. It publishes and edits a person's profile, projects, theories of change, funding, contributions and guild, after they sign in with an ATProto account. Each write is approved by the person first.

## Funding to Impact (for funders)

- [Funding to Impact](https://itfti.org/fti): publish what you fund in one JSON file on your own site.
- [The file format](https://itfti.org/fti/format) and [JSON schema](https://itfti.org/schema/fti-manifest-0.1.json), built on CommonGrants. Draft 0.1, CC0.
- [Contribution opportunities](https://itfti.org/fti/needs): a separate format for organisations to publish the skilled help they need, with its [schema](https://itfti.org/schema/fti-needs-0.1.json).
- https://fti.itfti.org/mcp: a remote MCP server that searches funding (grants, fellowships and funder directories), each result linked to its source.

## Optional

- [Changelog](https://itfti.org/changelog)
- [Fictional funder file](https://itfti.org/examples/fti-manifest.example.json)
- [Fictional needs file](https://itfti.org/examples/fti-needs.example.json)
`;

export function GET() {
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
