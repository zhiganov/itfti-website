import { Lexicons } from '@atproto/lexicon';
import project from '../lexicons/org.itfti.project.json' with { type: 'json' };
import theory from '../lexicons/org.itfti.theoryOfChange.json' with { type: 'json' };
import definitions from '../lexicons/org.itfti.defs.json' with { type: 'json' };
import strongRef from '../lexicons/com.atproto.repo.strongRef.json' with { type: 'json' };
import { httpsUrl } from './profile.js';
import { tocToText } from './toc-mermaid.mjs';

export const PROJECT = project.id;
export const THEORY = theory.id;
const lexicons = new Lexicons([project, theory, definitions, strongRef]);

export function allowsTheoryView(view, project) {
  return view === 'stated' || (view === 'inferred' && project?.unclaimed === true);
}

export const validRkey = (key) => typeof key === 'string' &&
  /^[a-zA-Z0-9.~_:-]{1,512}$/.test(key) && key !== '.' && key !== '..';

export function recordRef(uri, collection) {
  if (typeof uri !== 'string') return null;
  const match = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(uri);
  if (!match || match[2] !== collection || !validRkey(match[3])) return null;
  return { actor: match[1], key: match[3] };
}

export function projectPath(actor, key, theoryKey) {
  const path = `/project/${encodeURIComponent(actor)}/${encodeURIComponent(key)}`;
  return theoryKey ? `${path}/toc/${encodeURIComponent(theoryKey)}` : path;
}

export function parseProjectPath(path) {
  if (!path.startsWith('/project/')) return null;
  try {
    const [, , actor, key, segment, theoryKey, ...extra] = path.split('/').map(decodeURIComponent);
    if (!actor || !validRkey(key) || extra.length ||
      (segment !== undefined && (segment !== 'toc' || !validRkey(theoryKey)))) return null;
    return { actor, key, theoryKey };
  } catch {
    return null;
  }
}

export async function projectPageHolder(api, did) {
  const identity = await api.readIdentity(did).catch(() => null);
  const handle = identity?.handle && identity.handle !== 'handle.invalid' ? identity.handle : did;
  return {
    name: identity?.displayName?.trim() || (handle === did ? did : `@${handle}`),
    url: `https://bsky.app/profile/${encodeURIComponent(handle)}`,
  };
}

export class InvalidProjectRecord extends Error {}

export function validateProjectRecord(collection, record) {
  try {
    if (record?.$type !== collection) throw new Error('The record has the wrong type.');
    if (collection === PROJECT && typeof record.name === 'string' && !record.name.trim()) throw new Error('Enter a project name.');
    const checked = lexicons.validate(collection, record);
    if (!checked.success) {
      throw new Error(checked.error.message
        .replace('Record/areas', 'Areas of impact')
        .replace('Record/supportProfile', 'The support link'));
    }
    if (collection === PROJECT) {
      if (record.movedTo && !recordRef(record.movedTo, PROJECT)) throw new Error('The replacement project address is invalid.');
      if (record.supportProfile) httpsUrl(record.supportProfile, 'The support link');
      for (const entry of record.links || []) httpsUrl(entry.url, 'Project link');
      for (const report of record.reports || []) {
        httpsUrl(report.url, 'Report link');
        if (report.statusUrl) httpsUrl(report.statusUrl, 'Report status link');
      }
    } else {
      // Lexicon validation checks the fields; the generator checks the graph.
      tocToText(record);
    }
    return record;
  } catch (error) {
    throw new InvalidProjectRecord(error.message);
  }
}
