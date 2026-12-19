import { itfVersion } from './itf-release.mjs';

const funderByline = 'For funders. Draft 0.1.';
const funder = (title, summary) => ({ kind: 'draft', title, byline: funderByline, summary });

export const siteCards = {
  '/': {
    kind: 'home',
    title: 'Find the way from impact to funding.',
    summary: 'A plugin for the AI assistant you already use, an MCP to find funding that fits, and a file format funders publish.',
  },
  '/itf': {
    title: 'Impact to Funding',
    byline: `For builders. Experimental, ${itfVersion}.`,
    summary: 'Work out where your skills are useful, show what difference your work makes, and ask for support.',
  },
  '/fti': funder('Funding to Impact',
    'Say what you fund, for whom, how much and by when, in a file on your own site.'),
  '/fti/format': funder('Funding to Impact file format',
    'Download the draft schema and see how to describe funding calls in a public file.'),
  '/fti/publish': funder('Publish your funding opportunities',
    'Describe your funding programmes, check the file against the schema, and link it from your site.'),
  '/fti/thanks': funder('Thanks for writing to ItFtI',
    'We’ll reply by email. While you wait, you can look through the format and publishing guide.'),
  '/fti/needs': funder('Contribution opportunities',
    'Describe the work your organisation needs and show what’s paid, pro bono or still undecided.'),
  '/fti/needs/publish': funder('Publish a request for skilled help',
    'Tell people what needs doing, what pay or expenses are available, and how to respond.'),
  '/how-it-works': {
    title: 'How it fits together',
    summary: 'Your AI assistant, two MCP servers, the app and your own ATProto account.',
  },
  '/changelog': {
    title: 'Changelog',
    summary: 'Recent updates to the ItFtI app, plugins and MCP servers.',
  },
};

export function siteCardFor(pathname) {
  const path = pathname.replace(/\/index\.html$/, '/').replace(/\.html$|\/$/g, '') || '/';
  const slug = path.slice(1).replaceAll('/', '-') || 'home';
  const card = siteCards[path];
  if (!card) throw new Error(`No share card is configured for ${path}`);
  return { slug, ...card, site: path === '/' ? 'itfti.org' : `itfti.org${path}` };
}
