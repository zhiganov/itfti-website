import { button, el } from './dom.js';
import { accountAvatar, accountField, validHandle } from './account-search.js';
import { accountName, handleOf } from './account-names.js';
import { validDid } from './profile.js';

// Contributors are kept one per line in a hidden field. Each person is checked
// as they are added, and a checked person is stored by DID. People see names,
// photos and handles, never DIDs.
const MAX = 50;
const lines = (text) => text.split('\n').map((value) => value.trim()).filter(Boolean);
const identities = new Map();

// Only accounts that were found are remembered; a failed read is tried again next time.
function identityOf(api, did) {
  if (!identities.has(did)) {
    identities.set(did, api.readIdentity(did).catch((error) => {
      identities.delete(did);
      throw error;
    }));
  }
  return identities.get(did);
}

// `suggested` (optional) is a promise of people who say they worked on the
// page (#202), from api.contributionsFor. They're listed under the field, so
// naming one is one click; anyone already listed is left out.
export function contributorPicker(value, { api, suggested = null }) {
  let nextId = 0;
  // Stored values are DIDs. A handle here (from an older draft) is checked like a new one.
  let entries = [...new Set(lines(value))].map((input) => (validDid(input)
    ? { id: nextId++, did: input, state: 'ok' }
    : { id: nextId++, input, state: 'checking' }));
  const hidden = el('input', { type: 'hidden', name: 'contributors' });
  const list = el('ul', { className: 'contributor-list', 'aria-label': 'Contributors' });
  // Messages share the search's live region, so the two never speak over each other.
  const announce = (message) => search.announce(message);

  function sync(message, { silent = false } = {}) {
    // A person not yet checked is kept by what was typed, so review still checks them.
    hidden.value = entries.map((entry) => entry.did || entry.input).join('\n');
    if (message !== undefined) announce(message);
    // The hidden field fires no input of its own; tell the form it changed.
    if (!silent) hidden.dispatchEvent(new Event('input', { bubbles: true }));
    draw();
  }

  function nameOf(entry) {
    return entry.identity ? accountName(entry.identity) : entry.input ? `@${entry.input}` : entry.state === 'error' ? 'Unknown account' : 'Loading…';
  }

  function remove(entry) {
    const index = entries.indexOf(entry);
    entries = entries.filter((item) => item !== entry);
    sync(`Removed ${nameOf(entry)}.`);
    // Keep the place: the next row's Remove, else the search field.
    (list.querySelectorAll('.contributor-list button')[Math.min(index, entries.length - 1)] || search.input).focus();
  }

  function row(entry) {
    const identity = entry.identity || { handle: entry.input || '' };
    const shownHandle = identity.displayName?.trim() ? handleOf(identity) : '';
    const detail = entry.state === 'checking' ? 'Checking…'
      : entry.state === 'error' ? entry.message : shownHandle;
    return el('li', {},
      el('span', { className: 'contributor-person' },
        accountAvatar(identity),
        el('span', {},
          el('span', { className: 'contributor-name' }, nameOf(entry)), ' ',
          detail && el('span', { className: entry.state === 'error' ? 'field-error' : 'hint', dir: entry.state === 'ok' ? 'ltr' : 'auto' }, detail))),
      button('Remove', { kind: 'quiet', size: 'sm', 'aria-label': `Remove ${nameOf(entry)}`, onClick: () => remove(entry) }));
  }

  let people = [];
  const suggestionList = el('ul', { className: 'contributor-list contributor-suggestions', 'aria-labelledby': 'contributor-suggestions-title' });
  const suggestions = el('div', { className: 'contributor-suggested', hidden: true },
    el('p', { className: 'contributor-suggested-title', id: 'contributor-suggestions-title' }, 'Say they worked on this'), suggestionList);

  function suggestionRow(person) {
    const name = accountName(person);
    const handle = handleOf(person);
    return el('li', {},
      el('span', { className: 'contributor-person' },
        accountAvatar(person),
        el('span', {}, `${person.displayName?.trim() && handle ? `${name} (${handle})` : name}: ${person.role}`)),
      button('Add', {
        kind: 'secondary', size: 'sm', 'aria-label': `Add ${name}`,
        onClick: () => {
          const index = shownSuggestions().indexOf(person);
          add(person.did, person);
          // Keep the place: the next suggestion's Add, else the search field.
          (suggestionList.querySelectorAll('button')[Math.min(index, shownSuggestions().length - 1)] || search.input).focus();
        },
      }));
  }

  const listed = (did) => entries.some((entry) => entry.did === did);
  const shownSuggestions = () => people.filter((person) => !listed(person.did));

  function draw() {
    list.replaceChildren(...entries.map(row));
    list.hidden = entries.length === 0;
    // Redrawn only when who is offered changes, so focus stays on an Add button.
    const shown = shownSuggestions();
    const offered = shown.map((person) => person.did).join(' ');
    if (offered !== suggestionList.dataset.offered) {
      suggestionList.dataset.offered = offered;
      suggestionList.replaceChildren(...shown.map(suggestionRow));
    }
    suggestions.hidden = shown.length === 0;
  }

  async function check(entry) {
    try {
      const did = entry.did || await api.resolveDid(entry.input);
      if (!entries.includes(entry)) return;
      // A typed DID must belong to an account Bluesky can find.
      let identity;
      try { identity = await identityOf(api, did); } catch (error) {
        if (!entry.did) identity = { did, handle: entry.input };
        else throw new Error('No account was found for that DID.');
      }
      if (!identity.handle && entry.input) identity = { ...identity, handle: entry.input };
      if (!entries.includes(entry)) return;
      if (entries.some((other) => other !== entry && other.did === did)) {
        entries = entries.filter((item) => item !== entry);
        sync(`${accountName(identity)} is already listed.`);
        return;
      }
      // A suggestion's name came from the index: the account's own details replace it.
      Object.assign(entry, { did, identity: entry.identity?.displayName && !entry.preview ? entry.identity : identity, state: 'ok' });
      delete entry.input;
      delete entry.preview;
      sync();
    } catch (error) {
      if (!entries.includes(entry)) return;
      Object.assign(entry, { state: 'error', message: `${error.message} Remove this row, or check the handle.` });
      sync(`${nameOf(entry)} couldn’t be checked.`);
    }
  }

  function add(raw, actor) {
    const input = raw.trim().replace(/^@+/, '').toLowerCase();
    if (!input) return;
    if (!validHandle(input) && !validDid(input)) {
      search.showError(`${raw.trim()} isn’t a full handle. Choose someone from the list, or type a handle such as name.bsky.social.`);
      return;
    }
    if (entries.some((entry) => entry.input === input || entry.did === input || entry.identity?.handle === input)) {
      search.clear();
      announce(`${validDid(input) ? 'That account' : `@${input}`} is already listed.`);
      return;
    }
    if (entries.length >= MAX) {
      search.showError(`You can name up to ${MAX} contributors.`);
      return;
    }
    search.clear();
    // A chosen suggestion already carries the name and photo the person recognised.
    const entry = validDid(input) ? { id: nextId++, did: input, state: 'checking', identity: actor ? { did: input, handle: actor.handle, displayName: actor.displayName } : undefined, preview: !!actor }
      : { id: nextId++, input, state: 'checking', identity: actor ? { ...actor, handle: input } : undefined };
    entries = [...entries, entry];
    sync(`Adding ${nameOf(entry)}…`);
    check(entry).then(() => {
      if (entries.includes(entry) && entry.state === 'ok') announce(`Added ${nameOf(entry)}${handleOf(entry.identity) && entry.identity.displayName?.trim() ? ` (${handleOf(entry.identity)})` : ''}.`);
    });
  }

  const search = accountField({
    label: 'Add a contributor', name: 'contributor-search',
    help: 'Only people who agreed. Type a name or handle.',
    search: api.searchAccounts, onChoose: (handle, actor) => add(handle, actor),
    // Add sits beside the field, as on the homepage lookup.
    action: button('Add', { kind: 'secondary', size: 'sm', onClick: () => add(search.input.value) }),
  });
  // Enter adds what was typed instead of submitting the whole form.
  search.input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      add(search.input.value);
    }
  });
  sync(undefined, { silent: true });
  for (const entry of entries) {
    if (entry.state === 'ok') {
      identityOf(api, entry.did).catch(() => ({ did: entry.did, handle: '' }))
        .then((identity) => { entry.identity = identity; if (entries.includes(entry)) draw(); });
    }
    else check(entry);
  }
  // One person per account, each line checked as the index can't be trusted.
  suggested?.then((found) => {
    const seen = new Set();
    people = (Array.isArray(found) ? found : []).filter((person) => validDid(person?.did) && typeof person.record?.role === 'string'
      && !seen.has(person.did) && seen.add(person.did))
      .map((person) => ({ did: person.did, handle: person.handle, displayName: person.displayName, role: person.record.role }));
    draw();
  }, () => { /* No suggestions: the field works as before. */ });
  const picker = el('fieldset', { className: 'contributor-picker', id: 'contributors', tabindex: '-1' },
    el('legend', {}, 'Contributors'),
    hidden, list, search.element, suggestions);
  // Adds a person by DID, as choosing them from the search does.
  picker.addContributor = (did, actor) => add(did, actor);
  return picker;
}
