import { el } from './dom.js';
import { accountField, validHandle } from './account-search.js';
import { accountName, handleOf } from './account-names.js';
import { validDid } from './profile.js';

// Contributors are kept one per line in a hidden field, as DIDs (stored) or
// handles (added here, resolved when the page is reviewed). People see names
// and handles, never DIDs.
const MAX = 50;
const lines = (text) => text.split('\n').map((value) => value.trim()).filter(Boolean);
const names = new Map();

function nameFor(api, value) {
  if (!validDid(value)) return Promise.resolve({ name: `@${value}`, handle: '' });
  if (!names.has(value)) {
    names.set(value, api.readIdentity(value).then(
      (identity) => ({ name: accountName(identity), handle: identity?.displayName?.trim() ? handleOf(identity) : '' }),
      () => ({ name: 'Unnamed account', handle: '' })));
  }
  return names.get(value);
}

export function contributorPicker(value, { api }) {
  let entries = [...new Set(lines(value))];
  const hidden = el('input', { type: 'hidden', name: 'contributors', value: entries.join('\n') });
  const list = el('ul', { className: 'contributor-list', 'aria-label': 'Contributors' });
  const status = el('p', { className: 'hint', 'aria-live': 'polite' });

  function changed(message) {
    hidden.value = entries.join('\n');
    status.textContent = message;
    // The hidden field fires no input of its own; tell the form it changed.
    hidden.dispatchEvent(new Event('input', { bubbles: true }));
    draw();
  }

  function draw() {
    list.replaceChildren(...entries.map((entry) => {
      const label = el('span', { className: 'contributor-name' }, validDid(entry) ? 'Loading…' : `@${entry}`);
      const detail = el('span', { className: 'hint', dir: 'ltr' });
      nameFor(api, entry).then(({ name, handle }) => {
        label.textContent = name;
        detail.textContent = handle;
        remove.setAttribute('aria-label', `Remove ${name}`);
      });
      const remove = el('button', {
        type: 'button', className: 'text-button', 'aria-label': 'Remove this contributor',
        onClick: () => {
          entries = entries.filter((item) => item !== entry);
          changed(`Removed ${label.textContent}.`);
          (search.input).focus();
        },
      }, 'Remove');
      return el('li', {}, el('span', {}, label, detail), remove);
    }));
    list.hidden = entries.length === 0;
  }

  function add(raw) {
    const handle = raw.trim().replace(/^@+/, '').toLowerCase();
    if (!handle) return;
    if (!validHandle(handle) && !validDid(handle)) {
      status.textContent = `${raw.trim()} isn’t a full handle. Choose someone from the list, or type a handle such as name.bsky.social.`;
      return;
    }
    search.clear();
    if (entries.includes(handle)) {
      status.textContent = `@${handle} is already listed.`;
      return;
    }
    if (entries.length >= MAX) {
      status.textContent = `You can name up to ${MAX} contributors.`;
      return;
    }
    entries = [...entries, handle];
    changed(`Added @${handle}.`);
  }

  const search = accountField({
    label: 'Add a contributor', name: 'contributor-search',
    help: 'Only name people who agreed to be listed. Type a name or handle and choose from the list.',
    search: api.searchAccounts, onChoose: add,
  });
  // Enter adds what was typed instead of submitting the whole form.
  search.input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      add(search.input.value);
    }
  });
  draw();
  return el('fieldset', { className: 'contributor-picker' },
    el('legend', {}, 'Contributors'),
    hidden, list, search.element,
    el('button', { type: 'button', className: 'button secondary small', onClick: () => add(search.input.value) }, 'Add'),
    status);
}
