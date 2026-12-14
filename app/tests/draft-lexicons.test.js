import assert from 'node:assert/strict';
import test from 'node:test';
import { Lexicons } from '@atproto/lexicon';
import definitions from '../lexicons/org.itfti.defs.json' with { type: 'json' };
import project from '../lexicons/org.itfti.project.json' with { type: 'json' };
import strongRef from '../lexicons/com.atproto.repo.strongRef.json' with { type: 'json' };
import group from '../lexicons/draft/org.itfti.group.json' with { type: 'json' };
import supports from '../lexicons/draft/org.itfti.supports.json' with { type: 'json' };

// The guild lexicons are still drafts: nothing in the app imports them yet.
// These checks keep them valid against the published definitions they use,
// and pin the shape a guild in an ordinary account needs. Fictional data only.
const lexicons = new Lexicons([definitions, project, strongRef, group, supports]);
const createdAt = '2026-12-14T10:00:00.000Z';
const projectUri = 'at://did:plc:fictionalguild000000000/org.itfti.project/3n0000000000a';

test('a guild in an ordinary account carries its own name, summary and links', () => {
  const record = {
    $type: 'org.itfti.group',
    kind: 'guild',
    name: 'Alder Methods Guild',
    summary: 'Keeps a set of open meeting methods going, across several projects.',
    areas: ['facilitation'],
    links: [{ url: 'https://example.org/', label: 'Website' }],
    createdAt,
  };
  assert.doesNotThrow(() => lexicons.assertValidRecord('org.itfti.group', record));
});

test('a guild record needs only its kind and date, for a group that takes its name from org.atgrp.about', () => {
  assert.doesNotThrow(() => lexicons.assertValidRecord('org.itfti.group', { $type: 'org.itfti.group', kind: 'guild', createdAt }));
  assert.throws(() => lexicons.assertValidRecord('org.itfti.group', { $type: 'org.itfti.group', kind: 'project', createdAt }));
});

test('supports names one project page by its record address, not only its account', () => {
  const record = {
    $type: 'org.itfti.supports',
    project: { name: 'Alder Navigator', did: 'did:plc:fictionalguild000000000', uri: projectUri },
    covers: 'Maintenance help and peer review',
    status: 'ongoing',
    createdAt,
  };
  assert.doesNotThrow(() => lexicons.assertValidRecord('org.itfti.supports', record));
});

test('supports no longer accepts a bare DID, which cannot tell two projects in one account apart', () => {
  const record = { $type: 'org.itfti.supports', project: 'did:plc:fictionalguild000000000', createdAt };
  assert.throws(() => lexicons.assertValidRecord('org.itfti.supports', record));
});
