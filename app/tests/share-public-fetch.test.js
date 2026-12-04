import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createPublicFetcher } from '../netlify/lib/public-fetch.js';
import { MAX_ARRAY_ITEMS } from '../src/transport.js';

const URL_STRING = 'https://pds.example.org/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Aexample';
const V4 = { address: '93.184.216.34', family: 4 };
const V6 = { address: '2606:4700::1111', family: 6 };

function fixture({ signal, answers = [V4], status = 200, headers = {}, chunks = ['{"record":null}'], lookup, get } = {}) {
  const dnsCalls = [];
  const connections = [];
  const incoming = Object.assign(new PassThrough(), {
    statusCode: status, headers: { 'content-type': 'application/json', ...headers },
  });
  const fetcher = createPublicFetcher(signal, {
    async lookup(...args) {
      dnsCalls.push(args);
      return lookup ? lookup() : answers;
    },
    get(options, receive) {
      connections.push(options);
      if (get) return get(options, receive);
      const request = new EventEmitter();
      queueMicrotask(() => {
        receive(incoming);
        if (chunks === null || incoming.destroyed) return;
        for (const chunk of chunks) incoming.write(Buffer.from(chunk));
        incoming.end();
      });
      return request;
    },
  });
  return { fetcher, dnsCalls, connections, incoming };
}

test('uses one resolution and dials only the preferred public IPv4, with hostname TLS and fixed GET headers', async () => {
  const { fetcher, dnsCalls, connections } = fixture({
    answers: [V6, { address: '10.0.0.1', family: 4 }, V4],
  });
  const response = await fetcher(URL_STRING, {
    cache: 'no-store', credentials: 'include', redirect: 'follow',
    headers: { Authorization: 'secret', Cookie: 'secret', Host: 'other.example.org', Referer: 'secret' },
  });
  assert.ok(response instanceof Response);
  assert.equal(response.url, URL_STRING);
  assert.equal(response.redirected, false);
  assert.deepEqual(await response.json(), { record: null });
  assert.deepEqual(dnsCalls, [['pds.example.org.', { all: true }]]);
  assert.equal(connections.length, 1);
  const { signal, ...options } = connections[0];
  assert.ok(signal instanceof AbortSignal);
  assert.deepEqual(options, {
    hostname: V4.address,
    servername: 'pds.example.org',
    rejectUnauthorized: true,
    port: 443,
    path: '/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Aexample',
    method: 'GET',
    agent: false,
    headers: { Host: 'pds.example.org', Accept: 'application/json', 'Accept-Encoding': 'identity' },
  });
});

test('supports a vetted IPv6 destination, canonical hostname, and explicit HTTPS port', async () => {
  const { fetcher, dnsCalls, connections } = fixture({
    answers: [{ address: '192.168.0.1', family: 4 }, V6],
  });
  const response = await fetcher(new URL('https://PDS.example.org.:8443/public#ignored'));
  assert.equal(response.url, 'https://pds.example.org:8443/public');
  assert.deepEqual(dnsCalls, [['pds.example.org.', { all: true }]]);
  assert.equal(connections.length, 1);
  assert.equal(connections[0].hostname, V6.address);
  assert.equal(connections[0].servername, 'pds.example.org');
  assert.equal(connections[0].headers.Host, 'pds.example.org:8443');
  assert.equal(connections[0].port, '8443');
  assert.equal(connections[0].path, '/public');
});

test('rejects non-HTTPS, credential-bearing, literal, local and ambiguous URLs before DNS', async () => {
  const { fetcher, dnsCalls, connections } = fixture();
  for (const url of [
    'http://pds.example.org', 'https://user:pass@pds.example.org', 'https://@pds.example.org',
    'https://93.184.216.34', 'https://127.1', 'https://0x7f000001', 'https://2130706433',
    'https://[2606:4700::1111]', 'https://[::ffff:127.0.0.1]', 'https://host.localhost.',
    'https://host.local', 'https://host.internal', 'https://host.home.arpa', 'https://host',
    'https:///pds.example.org', 'https://pds.example.org\\other', 'https://pds.\nexample.org',
    'https://pds..example.org', 'https://pds.example.org:0', '/public',
  ]) {
    await assert.rejects(fetcher(url), /public DNS hostname|HTTPS URL/, url);
  }
  assert.equal(dnsCalls.length, 0);
  assert.equal(connections.length, 0);
});

test('rejects writes and a GET body before DNS', async () => {
  const { fetcher, dnsCalls, connections } = fixture();
  await assert.rejects(fetcher(URL_STRING, { method: 'POST' }), /only support GET/);
  await assert.rejects(fetcher(URL_STRING, { method: 'GET', body: '' }), /without a request body/);
  assert.equal(dnsCalls.length, 0);
  assert.equal(connections.length, 0);
});

test('rejects DNS answers without any publicly routable candidate', async () => {
  for (const address of [
    '0.0.0.1', '10.0.0.1', '100.64.0.1', '127.1.2.3', '169.254.0.1', '172.31.0.1',
    '192.0.0.9', '192.0.2.1', '192.88.99.2', '192.168.0.1', '198.19.0.1', '198.51.100.1',
    '203.0.113.1', '224.0.0.1', '240.0.0.1', '255.255.255.255',
    '::', '::1', '::ffff:7f00:1', '::ffff:93.184.216.34', '64:ff9b::a00:1', '100::1',
    '2001::1', '2001:2::1', '2001:db8::1', '2002:a00:1::', '3fff:fff::1', 'fc00::1',
    'fe80::1', 'fec0::1', 'ff02::1',
  ]) {
    const { fetcher, connections } = fixture({ answers: [{ address, family: address.includes(':') ? 6 : 4 }] });
    await assert.rejects(fetcher(URL_STRING), /no public DNS address/, address);
    assert.equal(connections.length, 0);
  }
  const { fetcher, connections } = fixture({ answers: [] });
  await assert.rejects(fetcher(URL_STRING), /no public DNS address/);
  assert.equal(connections.length, 0);
});

test('rejects malformed DNS answers even alongside a good answer, and does not retry DNS failure', async () => {
  for (const invalid of [null, { address: '93.184.216.34', family: 6 },
    { address: '2606:4700::1111%en0', family: 6 }, { address: 'pds.example.org', family: 4 }]) {
    const { fetcher, connections } = fixture({ answers: [V4, invalid] });
    await assert.rejects(fetcher(URL_STRING), /Invalid public DNS answer/);
    assert.equal(connections.length, 0);
  }
  const { fetcher, dnsCalls, connections } = fixture({ lookup() { throw new Error('DNS failure'); } });
  await assert.rejects(fetcher(URL_STRING), /DNS failure/);
  assert.equal(dnsCalls.length, 1);
  assert.equal(connections.length, 0);
});

test('refuses redirects, including to another hostname, and closes the response without retry', async () => {
  for (const status of [301, 302, 303, 304, 307, 308]) {
    const { fetcher, dnsCalls, connections, incoming } = fixture({
      status, headers: { location: 'https://other.example.org/redirected' }, chunks: null,
    });
    await assert.rejects(fetcher(URL_STRING), /refuse redirects/);
    assert.equal(dnsCalls.length, 1);
    assert.equal(connections.length, 1);
    assert.equal(incoming.destroyed, true);
  }
});

test('refuses protocol upgrades and destroys the upgraded socket', async () => {
  const socket = new PassThrough();
  const { fetcher } = fixture({
    get() {
      const request = new EventEmitter();
      queueMicrotask(() => request.emit('upgrade', null, socket));
      return request;
    },
  });
  await assert.rejects(fetcher(URL_STRING), /refuse protocol upgrades/);
  assert.equal(socket.destroyed, true);
});

test('a connection error does not trigger a second socket or DNS lookup', async () => {
  const failure = new Error('TLS connection failed');
  const { fetcher, dnsCalls, connections } = fixture({
    answers: [V4, V6],
    get() {
      const request = new EventEmitter();
      queueMicrotask(() => request.emit('error', failure));
      return request;
    },
  });
  await assert.rejects(fetcher(URL_STRING), error => error === failure);
  assert.equal(dnsCalls.length, 1);
  assert.equal(connections.length, 1);
  assert.equal(connections[0].hostname, V4.address);
});

test('preserves ordinary upstream errors as responses and closes bodyless responses', async () => {
  const failed = fixture({ status: 404, chunks: ['{"error":"RecordNotFound"}'] });
  const response = await failed.fetcher(URL_STRING);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'RecordNotFound' });

  for (const status of [204, 205]) {
    const { fetcher, incoming } = fixture({ status, chunks: null });
    const empty = await fetcher(URL_STRING);
    assert.equal(empty.status, status);
    assert.equal(empty.body, null);
    assert.equal(incoming.destroyed, true);
  }
});

test('rejects unexpected content encoding and inherits boundedFetch declared and streamed body limits', async () => {
  const compressed = fixture({ headers: { 'content-encoding': 'gzip' }, chunks: null });
  await assert.rejects(compressed.fetcher(URL_STRING), /uncompressed response/);
  assert.equal(compressed.incoming.destroyed, true);

  const declared = fixture({ headers: { 'content-length': String(512 * 1024 + 1) }, chunks: null });
  await assert.rejects(declared.fetcher(URL_STRING), /response is too large/);
  assert.equal(declared.incoming.destroyed, true);

  const streamed = fixture({ chunks: [Buffer.alloc(256 * 1024), Buffer.alloc(256 * 1024), 'a'] });
  await assert.rejects(streamed.fetcher(URL_STRING), /response is too large/);
  assert.equal(streamed.incoming.destroyed, true);

  const array = fixture({ chunks: [JSON.stringify({ values: Array(MAX_ARRAY_ITEMS + 1).fill(0) })] });
  await assert.rejects(array.fetcher(URL_STRING), /unexpectedly long list/);
});

test('an elapsed shared deadline rejects pending DNS and a late answer cannot connect', async () => {
  const shared = new AbortController();
  const reason = new DOMException('Preview deadline elapsed', 'TimeoutError');
  let finishLookup;
  const slowLookup = new Promise(resolve => { finishLookup = resolve; });
  const { fetcher, dnsCalls, connections } = fixture({ signal: shared.signal, lookup: () => slowLookup });
  const read = fetcher(URL_STRING);
  await setImmediate();
  assert.equal(dnsCalls.length, 1);
  shared.abort(reason);
  await assert.rejects(read, error => error === reason);
  finishLookup([V4]);
  await setImmediate();
  assert.equal(connections.length, 0);
  await assert.rejects(fetcher(URL_STRING), error => error === reason);
  assert.equal(dnsCalls.length, 1);
});

test('pending DNS lookups keep their slots after caller aborts and release them when they settle', async () => {
  let finishLookups;
  const pending = new Promise(resolve => { finishLookups = resolve; });
  const caller = new AbortController();
  const active = Array.from({ length: 4 }, () => fixture({ lookup: () => pending }));
  const reads = active.map(({ fetcher }) => fetcher(URL_STRING, { signal: caller.signal }));
  const denied = fixture();
  try {
    await setImmediate();
    caller.abort();
    await Promise.all(reads.map(read => assert.rejects(read, { name: 'AbortError' })));
    assert.ok(active.every(({ dnsCalls }) => dnsCalls.length === 1));
    await assert.rejects(denied.fetcher(URL_STRING), /Public DNS is busy/);
    assert.equal(denied.dnsCalls.length, 0);
  } finally {
    finishLookups([V4]);
    await setImmediate();
  }
  assert.ok(active.every(({ connections }) => connections.length === 0));
  assert.equal((await denied.fetcher(URL_STRING)).status, 200);
});

test('a caller abort reaches the HTTPS request and tears down a pending body', async () => {
  const shared = new AbortController();
  const caller = new AbortController();
  const { fetcher, connections, incoming } = fixture({ signal: shared.signal, chunks: null });
  const read = fetcher(URL_STRING, { signal: caller.signal });
  await setImmediate();
  assert.equal(connections.length, 1);
  assert.equal(incoming.destroyed, false);
  caller.abort();
  await assert.rejects(read, { name: 'AbortError' });
  assert.equal(connections[0].signal.aborted, true);
  assert.equal(incoming.destroyed, true);
  assert.equal(shared.signal.aborted, false);
});
