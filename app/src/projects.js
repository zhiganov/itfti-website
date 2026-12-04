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

export class InvalidProjectRecord extends Error {}

export function validateProjectRecord(collection, record) {
  try {
    if (record?.$type !== collection || !lexicons.validate(collection, record).success) throw new Error();
    if (collection === PROJECT) {
      if (!record.name.trim() || (record.movedTo && !recordRef(record.movedTo, PROJECT))) throw new Error();
      if (record.supportProfile) httpsUrl(record.supportProfile);
      for (const entry of record.links || []) httpsUrl(entry.url);
      for (const report of record.reports || []) {
        httpsUrl(report.url);
        if (report.statusUrl) httpsUrl(report.statusUrl);
      }
    } else {
      // Lexicon validation checks the fields; the generator checks the graph.
      tocToText(record);
    }
    return record;
  } catch {
    throw new InvalidProjectRecord();
  }
}
