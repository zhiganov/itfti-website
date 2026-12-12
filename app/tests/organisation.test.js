import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOrganisation } from '../src/organisation.js';

const did = `did:plc:${'o'.repeat(24)}`;
const api = (records) => ({
  async readRecordAt(repo, collection, rkey) {
    const record = records[`${repo}/${collection}/${rkey}`];
    return record ? { record, cid: 'bafy' } : null;
  },
});
const org = (extra = {}) => ({ $type: 'app.certified.actor.organization', createdAt: '2026-01-01T00:00:00Z', ...extra });
const key = `${did}/app.certified.actor.organization/self`;

test('the line gives legal name, type, place and founding year, leaving out what is missing', async () => {
  const records = {
    [key]: org({ legalName: 'Maple Desk CIC', organizationType: ['social-enterprise', 'Nonprofit'], foundedDate: '2019-04-01T00:00:00Z',
      location: { uri: `at://${did}/app.certified.location/3lloc`, cid: 'bafy' } }),
    [`${did}/app.certified.location/3lloc`]: { $type: 'app.certified.location', name: 'Leeds' },
  };
  assert.deepEqual(await readOrganisation(api(records), did), ['Maple Desk CIC', 'social enterprise, nonprofit', 'Leeds', { founded: '2019' }]);
  // Without a legal name there is no line.
  assert.equal(await readOrganisation(api({ [key]: org({ organizationType: ['cooperative'], foundedDate: '2019-01-01' }) }), did), null);
  // Types keep their author's spelling unless they're the lexicon's own examples.
  assert.deepEqual(await readOrganisation(api({ [key]: org({ legalName: 'Riverside Ltd', organizationType: ['non-profit', 'LLC', 'ngo', 'charity'] }) }), did),
    ['Riverside Ltd', 'non-profit, LLC, NGO']);
  // A very long legal name is cut at a word.
  const [name] = await readOrganisation(api({ [key]: org({ legalName: `${'Community repair network '.repeat(10)}Ltd` }) }), did);
  assert.ok(name.length <= 120 && name.endsWith('…'), name);
});

test('a country code location reads as the country name', async () => {
  const records = {
    [key]: org({ legalName: 'Grow Club', location: { uri: `at://${did}/app.certified.location/3lc`, cid: 'bafy' } }),
    [`${did}/app.certified.location/3lc`]: { $type: 'app.certified.location', locationType: 'country-code', location: 'nz' },
  };
  assert.deepEqual(await readOrganisation(api(records), did), ['Grow Club', 'New Zealand']);
});

test('no profile, an empty one, or an unlisted one shows nothing', async () => {
  assert.equal(await readOrganisation(api({}), did), null);
  assert.equal(await readOrganisation(api({ [key]: org() }), did), null);
  assert.equal(await readOrganisation(api({ [key]: org({ legalName: 'Hidden Ltd', visibility: 'unlisted' }) }), did), null);
});
