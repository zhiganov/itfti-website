import assert from 'node:assert/strict';
import test from 'node:test';
import { clearHandles, forgetHandle, HANDLE_MAX_AGE_MS, handleCount, knownHandle, MAX_HANDLES, normaliseHandle, rememberHandle, setHandleClock } from '../src/addresses.js';
import { createApi, HandleNotFoundError } from '../src/api.js';
import { parseProfilePath, permanentProfilePath, profilePath } from '../src/profile.js';
import { parseProjectPath, permanentProjectPath, projectPath } from '../src/projects.js';

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const OTHER = 'did:plc:zyxwvutsrqponmlkjihgfedc';
const KEY = '3n4fgtc6zus2h';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

test('only valid, verified handles are remembered, lowercased and without @', () => {
  forgetHandle(DID);
  rememberHandle(DID, 'handle.invalid');
  assert.equal(knownHandle(DID), '');
  rememberHandle(DID, 'not a handle');
  assert.equal(knownHandle(DID), '');
  rememberHandle('citizen-infra.org', 'citizen-infra.org');
  assert.equal(knownHandle('citizen-infra.org'), '');
  rememberHandle(DID, '@Citizen-Infra.org');
  assert.equal(knownHandle(DID), 'citizen-infra.org');
  // An invalid handle later leaves the verified one alone.
  rememberHandle(DID, 'handle.invalid');
  assert.equal(knownHandle(DID), 'citizen-infra.org');
  // A handle names one account: moving it forgets the old pairing.
  rememberHandle(OTHER, 'citizen-infra.org');
  assert.equal(knownHandle(DID), '');
  assert.equal(knownHandle(OTHER), 'citizen-infra.org');
  forgetHandle(OTHER);
  assert.equal(normaliseHandle(' @Maple-Desk.Example '), 'maple-desk.example');
  assert.equal(normaliseHandle('handle.invalid'), '');
});

test('page paths use a known handle, else the DID; permanent paths always use the DID', () => {
  forgetHandle(DID);
  assert.equal(projectPath(DID, KEY), `/project/${encodeURIComponent(DID)}/${KEY}`);
  assert.equal(profilePath(DID), `/profile/${encodeURIComponent(DID)}`);
  rememberHandle(DID, 'citizen-infra.org');
  assert.equal(projectPath(DID, KEY), `/project/citizen-infra.org/${KEY}`);
  assert.equal(projectPath(DID, KEY, '3n4fgtc6zus2i'), `/project/citizen-infra.org/${KEY}/toc/3n4fgtc6zus2i`);
  assert.equal(profilePath(DID), '/profile/citizen-infra.org');
  assert.equal(profilePath('@Maple-Desk.Example'), '/profile/maple-desk.example');
  assert.equal(permanentProjectPath(DID, KEY), `/project/${encodeURIComponent(DID)}/${KEY}`);
  assert.equal(permanentProjectPath(DID, KEY, 'v1'), `/project/${encodeURIComponent(DID)}/${KEY}/toc/v1`);
  assert.equal(permanentProfilePath(DID), `/profile/${encodeURIComponent(DID)}`);
  assert.throws(() => profilePath('not a handle'), /valid ATProto DID or handle/);
  assert.throws(() => profilePath(undefined), /valid ATProto DID or handle/);
  assert.throws(() => permanentProfilePath('citizen-infra.org'), /valid ATProto DID/);
  assert.throws(() => permanentProjectPath('citizen-infra.org', KEY), /valid ATProto DID/);
  forgetHandle(DID);
});

test('profile and project addresses accept a handle or a DID and reject the rest', () => {
  assert.deepEqual(parseProfilePath(`/profile/${encodeURIComponent(DID)}`), { did: DID });
  assert.deepEqual(parseProfilePath(`/profile/${DID}`), { did: DID });
  assert.deepEqual(parseProfilePath('/profile/citizen-infra.org'), { handle: 'citizen-infra.org' });
  assert.deepEqual(parseProfilePath('/profile/%40Citizen-Infra.org'), { handle: 'citizen-infra.org' });
  for (const bad of ['/profile/', '/profile/%zz', '/profile/handle.invalid', '/profile/nodot', '/profile/a.example/extra', '/projects/a.example']) {
    assert.equal(parseProfilePath(bad), null, bad);
  }
  assert.deepEqual(parseProjectPath(`/project/@Maple-Desk.Example/${KEY}`), { actor: 'maple-desk.example', key: KEY, theoryKey: undefined });
  assert.deepEqual(parseProjectPath(`/project/${encodeURIComponent(DID)}/${KEY}/toc/v1`), { actor: DID, key: KEY, theoryKey: 'v1' });
  assert.equal(parseProjectPath(`/project/not_a_handle/${KEY}`), null);
});

test('the API remembers handles it verified and forgets one the appview no longer verifies', async () => {
  forgetHandle(DID);
  let profileHandle = 'citizen-infra.org';
  const api = createApi(async (url) => {
    if (url.includes('plc.directory')) return json({ id: DID, alsoKnownAs: ['at://citizen-infra.org'] });
    if (url.includes('resolveHandle')) {
      if (url.includes('old.example')) return json({ error: 'InvalidRequest', message: 'Unable to resolve handle' }, 400);
      if (url.includes('down.example')) return json({ error: 'InternalServerError' }, 502);
      return json({ did: DID });
    }
    if (url.includes('getProfile')) return json({ did: DID, handle: profileHandle });
    throw new Error(`Unexpected ${url}`);
  });
  assert.equal(await api.resolveDid('@Citizen-Infra.org'), DID);
  assert.equal(knownHandle(DID), 'citizen-infra.org');
  profileHandle = 'handle.invalid';
  assert.equal((await api.readIdentity(DID)).handle, 'handle.invalid');
  assert.equal(knownHandle(DID), '');
  profileHandle = 'citizen-infra.org';
  await api.readIdentity(DID);
  assert.equal(knownHandle(DID), 'citizen-infra.org');
  // A handle no account has is told apart from a lookup that failed.
  await assert.rejects(api.resolveDid('old.example'), HandleNotFoundError);
  await assert.rejects(api.resolveDid('unbound.example'), HandleNotFoundError);
  await assert.rejects(api.resolveDid('down.example'), (error) => !(error instanceof HandleNotFoundError) && /couldn’t be checked/.test(error.message));
  forgetHandle(DID);
});

test('the handle cache keeps at most MAX_HANDLES accounts, dropping the oldest', () => {
  clearHandles();
  for (let i = 0; i <= MAX_HANDLES; i += 1) rememberHandle(`did:plc:cap${i}`, `cap${i}.example`);
  assert.equal(handleCount(), MAX_HANDLES);
  assert.equal(knownHandle('did:plc:cap0'), '');
  assert.equal(knownHandle(`did:plc:cap${MAX_HANDLES}`), `cap${MAX_HANDLES}.example`);
  // Remembering an account again makes it the newest.
  rememberHandle('did:plc:cap1', 'cap1.example');
  rememberHandle('did:plc:extra', 'extra.example');
  assert.equal(knownHandle('did:plc:cap1'), 'cap1.example');
  assert.equal(knownHandle('did:plc:cap2'), '');
  clearHandles();
});

test('a remembered handle ages out after a day', () => {
  clearHandles();
  let clock = 1_000_000;
  setHandleClock(() => clock);
  try {
    rememberHandle('did:plc:aging', 'aging.example');
    clock += HANDLE_MAX_AGE_MS;
    assert.equal(knownHandle('did:plc:aging'), 'aging.example');
    clock += 1;
    assert.equal(knownHandle('did:plc:aging'), '');
    assert.equal(handleCount(), 0);
  } finally {
    setHandleClock(null);
    clearHandles();
  }
});

test('a handle that moves to another account leaves the old one without it', () => {
  clearHandles();
  rememberHandle('did:plc:first', 'moved.example');
  rememberHandle('did:plc:second', 'moved.example');
  assert.equal(knownHandle('did:plc:first'), '');
  assert.equal(knownHandle('did:plc:second'), 'moved.example');
  // The old account's later handle doesn't free the new owner's.
  rememberHandle('did:plc:first', 'renamed.example');
  forgetHandle('did:plc:first');
  assert.equal(knownHandle('did:plc:second'), 'moved.example');
  clearHandles();
});
