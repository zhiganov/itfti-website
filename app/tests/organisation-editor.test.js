import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countries, countryOf, makeLocationRecord, makeOrganisationRecord, organisationFields } from '../src/organisation-editor.js';

const now = '2026-12-12T12:00:00.000Z';
const previous = { $type: 'app.certified.actor.organization', legalName: 'Old Ltd', organizationType: ['charity', 'trust'], foundedDate: '2015-06-01T00:00:00.000Z',
  logo: { uri: 'https://example.org/logo.png' }, location: { uri: 'at://did:plc:x/app.certified.location/3l', cid: 'bafy' }, createdAt: '2026-01-01T00:00:00.000Z' };

test('the form starts from the record in the account', () => {
  assert.deepEqual(organisationFields(previous, 'GB'), { legalName: 'Old Ltd', type: 'charity', founded: '2015', country: 'GB' });
  assert.deepEqual(organisationFields(null), { legalName: '', type: '', founded: '', country: '' });
});

test('saving changes only the four fields and keeps everything else', () => {
  const values = { legalName: ' New Ltd ', type: 'cooperative', founded: '2015', country: 'GB' };
  assert.deepEqual(makeOrganisationRecord(values, previous, { now }), { ...previous, legalName: 'New Ltd', organizationType: ['cooperative', 'trust'] });
  const cleared = makeOrganisationRecord({ legalName: 'New Ltd', type: '', founded: '', country: '' }, { ...previous, organizationType: ['charity'] }, { location: null, now });
  assert.equal(cleared.organizationType, undefined);
  assert.equal(cleared.foundedDate, undefined);
  assert.equal(cleared.location, undefined);
  assert.equal(cleared.logo.uri, 'https://example.org/logo.png');
  assert.equal(makeOrganisationRecord({ ...values, founded: '2020' }, previous, { now }).foundedDate, '2020-01-01T00:00:00.000Z');
  assert.equal(makeOrganisationRecord(values, null, { now }).createdAt, now);
});

test('a legal name and a four-digit year are required to save', () => {
  assert.throws(() => makeOrganisationRecord({ legalName: ' ', type: '', founded: '', country: '' }, null, { now }), { field: 'legalName' });
  assert.throws(() => makeOrganisationRecord({ legalName: 'A', type: '', founded: '19', country: '' }, null, { now }), { field: 'founded' });
});

test('a country is saved as a country-code location and read back', () => {
  const record = makeLocationRecord('NZ', now);
  assert.deepEqual(record.location, { $type: 'app.certified.location#string', string: 'NZ' });
  assert.equal(record.name, 'New Zealand');
  assert.equal(countryOf(record), 'NZ');
  assert.equal(countryOf({ locationType: 'country-code', location: 'gb' }), 'GB');
  assert.equal(countryOf({ locationType: 'coordinate-decimal', location: '1,2' }), '');
  assert.ok(countries().some(({ code }) => code === 'GB'));
  assert.ok(!countries().some(({ code }) => code === 'EU'));
  assert.throws(() => makeLocationRecord('ZZ', now), { field: 'country' });
});
