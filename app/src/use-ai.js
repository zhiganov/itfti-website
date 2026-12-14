// "Manage your pages with Claude or ChatGPT" on the home page (#172).
// Other pages link to it with USE_AI_PATH; the home page then scrolls to it
// and moves focus to its heading, which holds the id.
import { badge, button, buttonLink, el, link } from './dom.js';
import { ITF_INSTALL_URL, MCP_URL } from './config.js';

export const USE_AI_ID = 'use-ai';
export const USE_AI_PATH = `/#${USE_AI_ID}`;
export const USE_AI_LABEL = 'Manage with Claude or ChatGPT';

const srOnly = (text) => el('span', { className: 'sr-only' }, text);
const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' };

// The address with a button that copies it. If copying fails, the address
// stays on the page to select by hand and nothing else changes.
function address() {
  const status = el('span', { className: 'sr-only', role: 'status' });
  let timer;
  const copy = button('Copy address', { kind: 'secondary', size: 'sm', onClick: async () => {
    try {
      await navigator.clipboard.writeText(MCP_URL);
    } catch {
      return;
    }
    clearTimeout(timer);
    copy.textContent = 'Copied.';
    status.textContent = 'Copied.';
    timer = setTimeout(() => { copy.textContent = 'Copy address'; status.textContent = ''; }, 2000);
  } });
  return el('span', { className: 'use-ai-address' }, el('code', {}, MCP_URL), copy, status);
}

const TABS = [
  ['claude', 'Claude', () => [
    el('ol', { className: 'use-ai-steps' },
      el('li', {}, 'In Claude, open Settings, then Connectors.'),
      el('li', {}, 'Add a custom connector with this address: ', address()),
      el('li', {}, 'Sign in with your Bluesky account when Claude asks.')),
  ]],
  ['chatgpt', 'ChatGPT', () => [
    el('ol', { className: 'use-ai-steps' },
      el('li', {}, 'Go to ', link('https://chatgpt.com/plugins', ['chatgpt.com/plugins', srOnly(' (opens in a new tab)')]), ' and add a custom MCP server.'),
      el('li', {}, 'Use this address: ', address()),
      el('li', {}, 'Sign in with your Bluesky account when ChatGPT asks.')),
    el('p', { className: 'hint' }, 'On ChatGPT Pro you can read pages. Changing them needs a Business, Enterprise or Edu workspace.'),
  ]],
  ['terminal', 'Terminal agents', () => [
    el('p', {}, 'Claude Code, Codex CLI or OpenCode: install the full ItF skill.'),
    el('p', { className: 'use-ai-install' },
      buttonLink(`${ITF_INSTALL_URL}#install`, ['Install ItF', srOnly(' (opens in a new tab)')], { kind: 'secondary', size: 'sm', ...NEW_TAB })),
  ]],
];

export function useAiSection() {
  const tabs = [];
  const panels = [];
  const select = (index, focus = false) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  };
  const move = (event, index) => {
    const last = TABS.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next, true);
  };
  TABS.forEach(([id, label, content], index) => {
    tabs.push(el('button', {
      type: 'button', role: 'tab', id: `use-ai-tab-${id}`, 'aria-controls': `use-ai-panel-${id}`,
      'aria-selected': String(index === 0), tabindex: index === 0 ? '0' : '-1',
      onClick: () => select(index), onKeydown: (event) => move(event, index),
    }, el('span', { className: 'tab-label' }, label)));
    panels.push(el('div', {
      className: 'use-ai-panel', role: 'tabpanel', id: `use-ai-panel-${id}`, 'aria-labelledby': `use-ai-tab-${id}`, hidden: index !== 0,
    }, content()));
  });
  return el('section', { className: 'use-ai', 'aria-labelledby': USE_AI_ID },
    el('h2', { id: USE_AI_ID, tabindex: '-1' }, 'Manage your pages with Claude or ChatGPT'),
    el('p', { className: 'use-ai-badge' }, badge('New: not fully tested')),
    el('p', { className: 'lede' }, 'ItF connects your AI tool to your account. It drafts profile and project changes, and publishes each one after you approve it.'),
    el('div', { className: 'editor-tabs use-ai-tabs', role: 'tablist', 'aria-labelledby': USE_AI_ID }, tabs),
    panels,
    el('p', { className: 'hint use-ai-footer' }, 'Nothing is published until you approve it.'));
}

export function useAiLink(props = {}) {
  return buttonLink(USE_AI_PATH, USE_AI_LABEL, { kind: 'secondary', ...props });
}
