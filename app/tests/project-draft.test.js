import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DRAFT_MAX_BYTES } from '../src/draft.js';
import { parseProjectDraft } from '../src/project-draft.js';

const mapleDeskText = readFileSync(new URL('./fixtures/maple-desk-draft.json', import.meta.url), 'utf8');
const mapleDesk = JSON.parse(mapleDeskText);
const { format, project, theoryOfChange } = mapleDesk;
const parse = (draft) => parseProjectDraft(JSON.stringify(draft));
const uri = (actor, key = '3mwcj3b6uak2f') => `at://${actor}/org.itfti.project/${key}`;

test('the upstream Maple Desk draft is returned unchanged', () => {
  assert.deepEqual(parseProjectDraft(mapleDeskText), mapleDesk);
});

test('either part can stand alone, and both stated and inferred theories parse', () => {
  for (const draft of [
    { format, project },
    { format, theoryOfChange },
    { format, theoryOfChange: { ...theoryOfChange, view: 'inferred' } },
  ]) assert.deepEqual(parse(draft), draft);
});

test('an unclaimed draft takes a boolean flag', () => {
  const text = readFileSync(new URL('./fixtures/alder-tool-library-draft.json', import.meta.url), 'utf8');
  const draft = JSON.parse(text);
  assert.deepEqual(parseProjectDraft(text), draft);
  for (const unclaimed of ['true', 1, null]) {
    assert.throws(() => parse({ ...draft, project: { ...draft.project, unclaimed } }), /project: .*unclaimed.*boolean/);
  }
});

test('the shared size limit counts UTF-8 bytes and accepts exactly 48,000 bytes', () => {
  const text = JSON.stringify({ format, project: { name: 'É' } });
  const atLimit = text.padEnd(text.length + DRAFT_MAX_BYTES - Buffer.byteLength(text));
  assert.deepEqual(parseProjectDraft(atLimit), JSON.parse(text));
  assert.throws(() => parseProjectDraft(`${atLimit} `), /too large/);
});

test('invalid JSON and non-object wrappers and parts fail plainly', () => {
  assert.throws(() => parseProjectDraft(null), /Choose a JSON project draft/);
  assert.throws(() => parseProjectDraft('{'), /not valid JSON/);
  for (const input of [null, [], 'draft']) {
    assert.throws(() => parse(input), /The draft must be a JSON object/);
    assert.throws(() => parse({ format, project: input }), /project must be a JSON object/);
    assert.throws(() => parse({ format, theoryOfChange: input }), /theoryOfChange must be a JSON object/);
  }
});

test('wrapper and part validation problems are reported as separate lines', () => {
  assert.throws(() => parse({ format: 'itf.project-draft/2', anything: true }), {
    message: [
      'Unknown draft field "anything".',
      `format must be "${format}".`,
      'Include project, theoryOfChange, funding, or more than one of them.',
    ].join('\n'),
  });
  assert.throws(() => parse({ format, project: {}, theoryOfChange: {} }), {
    message: /^project: .*"name"\ntheoryOfChange: .*"view"$/,
  });
});

test('both parts refuse unknown fields and record-managed fields', () => {
  for (const [part, fields] of [
    ['project', ['$type', 'createdAt', 'updatedAt', 'movedTo', 'offeredTo', 'contributors', 'unknown']],
    ['theoryOfChange', ['$type', 'createdAt', 'updatedAt', 'project', 'unknown']],
  ]) {
    for (const field of fields) {
      const draft = { ...mapleDesk, [part]: { ...mapleDesk[part], [field]: true } };
      assert.throws(() => parse(draft), (error) => {
        assert.equal(error.message.split('\n')[0], `${part}: field "${field}" is not allowed in a draft.`);
        return true;
      });
    }
  }
});

test('a project URI requires a valid authority, collection and TID', () => {
  for (const projectUri of [
    uri('maple-desk.example.org'),
    uri('did:web:maple-desk.example.org', 'j222222222222'),
    uri('did:plc:abcdefghijklmnopqrstuvwx', '2222222222222'),
  ]) {
    const draft = { format, project, projectUri };
    assert.deepEqual(parse(draft), draft);
  }
  for (const projectUri of [
    null, 1, 'https://example.org', uri('invalid'),
    uri('maple-desk.example.org').replace('.project/', '.profile/'),
    ...['self', '3jzfcijpj2z21', '3JZFCIJPJ2Z2A', '3jzfcijpj2z2aa', '3jzfcijpj2z2',
      'kjzfcijpj2z2a', '3mwcj3b6uak2f?query', '3mwcj3b6uak2f#fragment', '3mwcj3b6uak2f\n']
      .map((key) => uri('maple-desk.example.org', key)),
  ]) assert.throws(() => parse({ format, project, projectUri }), /^Error: projectUri/);
});

test('nested project links and reports use the bundled lexicons', () => {
  const report = {
    id: 'first', url: 'https://example.org/report', revision: '1', provenance: 'self-report', state: 'current',
  };
  const draft = { format, project: { ...project, reports: [report] } };
  assert.deepEqual(parse(draft), draft);
  assert.throws(() => parse({ format, project: { ...project, links: [{ url: report.url }] } }),
    /project: .*links\/0 .*"label"/);
  assert.throws(() => parse({ format, project: { ...project, reports: [{ ...report, provenance: 'verified' }] } }),
    /project: .*reports\/0\/provenance/);
});

test('theory lexicon checks apply to nodes, assumptions and evidence', () => {
  for (const [change, message] of [
    [(theory) => { theory.nodes[0].label = 'é'.repeat(121); }, /theoryOfChange: .*nodes\/0\/label/],
    [(theory) => { theory.links[0].assumptions = ['é'.repeat(201)]; }, /theoryOfChange: .*links\/0\/assumptions\/0/],
    [(theory) => { theory.links[0].evidence[0].url = 'relative-path'; }, /theoryOfChange: .*links\/0\/evidence\/0\/url/],
    [(theory) => { delete theory.links[0].support; }, /theoryOfChange: .*links\/0 .*"support"/],
  ]) {
    const draft = structuredClone(mapleDesk);
    change(draft.theoryOfChange);
    assert.throws(() => parse(draft), message);
  }
});

test('the theory graph rejects invalid or duplicate IDs, missing nodes and self-links', () => {
  for (const [change, message] of [
    [(theory) => { theory.nodes[0].id = 'uppercase-ID'; }, /Invalid node id/],
    [(theory) => { theory.nodes.push(theory.nodes[0]); }, /Duplicate node id/],
    [(theory) => { theory.links[0].to = 'absent'; }, /missing node absent/],
    [(theory) => { theory.links[0].to = theory.links[0].from; }, /Self-link/],
  ]) {
    const draft = structuredClone(mapleDesk);
    change(draft.theoryOfChange);
    assert.throws(() => parse(draft), message);
  }
});

test('draft text quoted in a graph error cannot add problem lines', () => {
  const draft = structuredClone(mapleDesk);
  draft.theoryOfChange.links[0].to = 'absent\nnode';
  assert.throws(() => parse(draft), {
    message: 'theoryOfChange: Link from workshops to absent node: missing node absent node',
  });
});

// Fictional accounts and records.
const offeredUri = 'at://did:plc:fictionalneighbours00000000/org.itfti.project/3mwcj3b6uak2f';
const readingRef = {
  uri: 'at://did:plc:fictionalneighbours00000000/org.itfti.theoryOfChange/3mwcj3b6uak3z',
  cid: 'bafkreifoetmfh2grx6ewkt4yojsikrgywjy3ruhph3hxf5w3bozatxwg3q',
};

test('a page started from an offered one carries movedFrom and readings', () => {
  const draft = { format, project: { ...project, movedFrom: offeredUri, readings: [readingRef] }, theoryOfChange };
  assert.deepEqual(parse(draft), draft);
});

test('movedFrom names one project and starts a new page, claimed or not', () => {
  for (const movedFrom of ['https://app.itfti.org/project/x', offeredUri.replace('org.itfti.project', 'org.itfti.theoryOfChange'), 7]) {
    assert.throws(() => parse({ format, project: { ...project, movedFrom } }), /movedFrom|project:/);
  }
  assert.throws(() => parse({ format, project: { ...project, movedFrom: offeredUri }, projectUri: uri('did:web:maple-desk.example') }),
    /movedFrom starts a new page, so leave out projectUri/);
  // A page can also move between two accounts that don't run the project.
  assert.equal(parse({ format, project: { ...project, movedFrom: offeredUri, unclaimed: true } }).project.unclaimed, true);
});

test('readings are exact versions of theory records', () => {
  assert.throws(() => parse({ format, project: { ...project, readings: [{ uri: readingRef.uri }] } }), /project:/);
  assert.throws(() => parse({ format, project: { ...project, readings: [{ ...readingRef, uri: offeredUri }] } }),
    /reconstruction 1 in readings must point to one org.itfti.theoryOfChange record/);
});


test('a draft theory may carry its focus (ttW#210)', () => {
  const draft = { format, theoryOfChange: { ...theoryOfChange, focus: 'flywheel' } };
  assert.deepEqual(parse(draft), draft);
});

// A guild's theory of change (#178): a draft that names the guild record holds
// only the theory.
const guildUri = 'at://did:web:lantern-guild.example/org.itfti.group/self';

test('a guild draft holds a stated theory of change and its guildUri', () => {
  for (const draft of [
    { format, guildUri, theoryOfChange },
    { format, guildUri, theoryOfChange: { ...theoryOfChange, focus: 'flywheel' } },
  ]) assert.deepEqual(parse(draft), draft);
});

test('a guild draft refuses project, funding and projectUri alongside guildUri', () => {
  const funding = [{ funder: { name: 'Fictional Fund', website: 'https://example.org/fund' } }];
  for (const [name, value] of [['project', project], ['funding', funding], ['projectUri', uri('did:web:lantern-guild.example')]]) {
    assert.throws(() => parse({ format, guildUri, theoryOfChange, [name]: value }),
      { message: new RegExp(`^guildUri is for a guild's theory of change, so leave out ${name}\\.$`, 'm') });
  }
  assert.throws(() => parse({ format, guildUri }), /guildUri is for a guild's theory of change, so include theoryOfChange\./);
});

test('a guild draft names one org.itfti.group record with the key self, and the guild’s own theory', () => {
  for (const wrong of [
    'at://did:web:lantern-guild.example/org.itfti.group/3mwcj3b6uak2f',
    'at://did:web:lantern-guild.example/org.itfti.project/self',
    'at://did:web:lantern-guild.example/org.itfti.supports/self',
    'https://app.itfti.org/guild/lantern-guild.example',
    7,
  ]) {
    assert.throws(() => parse({ format, guildUri: wrong, theoryOfChange }),
      /guildUri must be an at:\/\/ URI for one org.itfti.group record with the key self\./);
  }
  assert.throws(() => parse({ format, guildUri, theoryOfChange: { ...theoryOfChange, view: 'inferred' } }),
    /theoryOfChange: A guild page shows only the guild’s own theory of change\./);
});
