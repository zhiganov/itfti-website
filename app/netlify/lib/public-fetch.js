import { lookup as dnsLookup } from 'node:dns/promises';
import { get as httpsGet } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { addAbortSignal, Readable } from 'node:stream';
import { boundedFetch } from '../../src/transport.js';

// Exclude IANA non-public and reserved networks, including multicast.
const nonPublic = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) nonPublic.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
]) nonPublic.addSubnet(address, prefix, 'ipv6');

// A positive IPv6 scope also excludes mapped IPv4, local addresses and NAT64's well-known prefixes.
const globalUnicast = new BlockList();
globalUnicast.addSubnet('2000::', 3, 'ipv6');
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MAX_PENDING_LOOKUPS = 4;
let pendingLookups = 0;

function publicUrl(input) {
  const raw = input instanceof URL ? input.href : input;
  // Reject ambiguous authority syntax before URL normalization, including empty userinfo.
  if (typeof raw !== 'string' || !/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(raw) ||
    /[\x00-\x20\x7f\\]/.test(raw)) {
    throw new Error('Public reads require an HTTPS URL without credentials.');
  }
  const url = new URL(raw);
  const hostname = url.hostname.replace(/\.$/, '');
  const labels = hostname.split('.');
  if (url.username || url.password || url.port === '0' || isIP(hostname) ||
    labels.length < 2 || hostname.length > 253 || labels.some(label => !dnsLabel.test(label)) ||
    /(?:^|\.)(?:localhost|local|internal|home\.arpa)$/.test(hostname)) {
    throw new Error('Public reads require a public DNS hostname.');
  }
  url.hostname = hostname;
  url.hash = '';
  return url;
}

async function resolveAddress(hostname, signal, lookup) {
  signal.throwIfAborted();
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  let answers;
  try {
    const resolution = Promise.resolve().then(async () => {
      signal.throwIfAborted();
      if (pendingLookups >= MAX_PENDING_LOOKUPS) throw new Error('Public DNS is busy.');
      pendingLookups++;
      try {
        // An absolute query prevents resolver search suffixes from changing the destination.
        return await lookup(`${hostname}.`, { all: true });
      } finally {
        // The OS lookup can outlive the request. Hold its slot until it settles.
        pendingLookups--;
      }
    });
    answers = await Promise.race([aborted, resolution]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }

  if (!Array.isArray(answers)) throw new Error('Invalid public DNS answer.');
  const publicAnswers = answers.filter((answer) => {
    const { address, family } = answer ?? {};
    if (typeof address !== 'string' || address.includes('%') ||
      (family !== 4 && family !== 6) || isIP(address) !== family) {
      throw new Error('Invalid public DNS answer.');
    }
    if (family === 4) return !nonPublic.check(address, 'ipv4');
    return globalUnicast.check(address, 'ipv6') && !nonPublic.check(address, 'ipv6');
  });
  const selected = publicAnswers.find(answer => answer.family === 4) ?? publicAnswers[0];
  if (!selected) throw new Error('The hostname has no public DNS address.');
  return selected.address;
}

function requestAddress(url, address, signal, get) {
  signal.throwIfAborted(); // A late DNS completion must never start a connection.
  return new Promise((resolve, reject) => {
    const request = get({
      // Dial the numeric address directly. Retain the original hostname for SNI and certificate verification.
      hostname: address,
      servername: url.hostname,
      rejectUnauthorized: true,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: 'GET',
      agent: false,
      headers: { Host: url.host, Accept: 'application/json', 'Accept-Encoding': 'identity' },
      signal,
    }, (incoming) => {
      try {
        signal.throwIfAborted();
        const { statusCode: status, statusMessage: statusText, headers } = incoming;
        if (status >= 300 && status < 400) throw new Error('Public reads refuse redirects.');
        const encoding = headers['content-encoding'];
        if (encoding && encoding.toLowerCase() !== 'identity') {
          throw new Error('Public reads require an uncompressed response.');
        }
        const empty = status === 204 || status === 205;
        const body = empty ? null : Readable.toWeb(addAbortSignal(signal, incoming), {
          strategy: { highWaterMark: 0 },
        });
        const response = new Response(body, { status, statusText, headers });
        Object.defineProperty(response, 'url', { value: url.href });
        if (empty) incoming.destroy();
        resolve(response);
      } catch (error) {
        incoming.destroy();
        reject(error);
      }
    });
    request.once('error', reject);
    request.once('upgrade', (_response, socket) => {
      socket.destroy();
      reject(new Error('Public reads refuse protocol upgrades.'));
    });
  });
}

export function createPublicFetcher(signal, { lookup = dnsLookup, get = httpsGet } = {}) {
  return async (input, { method = 'GET', body, signal: callerSignal } = {}) => {
    if (typeof method !== 'string' || method.toUpperCase() !== 'GET' || body != null) {
      throw new Error('Public reads only support GET without a request body.');
    }
    const url = publicUrl(input);
    const signals = [signal, callerSignal].filter(Boolean);
    return boundedFetch(url, { signal: AbortSignal.any(signals) }, async (target, { signal: readSignal }) => {
      const address = await resolveAddress(target.hostname, readSignal, lookup);
      return requestAddress(target, address, readSignal, get);
    });
  };
}
