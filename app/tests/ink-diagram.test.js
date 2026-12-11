import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inkDiagram } from '../src/theory-diagram.js';
import { tocToMermaid } from '../src/toc-mermaid.mjs';

const theory = JSON.parse(readFileSync(new URL('./fixtures/maple-desk.json', import.meta.url))).theory;

test('the diagram uses one ink on paper, with node kinds told apart by rule weight', () => {
  const text = inkDiagram(tocToMermaid(theory));
  const classDefs = text.split('\n').filter((line) => line.trim().startsWith('classDef'));
  assert.equal(classDefs.length, 5);
  for (const line of classDefs) {
    assert.match(line, /fill:#f7f5f2,stroke:#890405,stroke-width:\dpx/);
    assert.doesNotMatch(line, /#fff\b|#fbeaea|#f3d0d0|#8a0000/);
  }
  assert.match(text, /classDef outcome .*stroke-width:2px/);
  assert.match(text, /classDef impact .*stroke-width:3px/);
  assert.match(text, /classDef condition .*stroke-dasharray:4 3/);
  const rest = (value) => value.split('\n').filter((line) => !line.trim().startsWith('classDef')).join('\n');
  assert.equal(rest(text), rest(tocToMermaid(theory)), 'only the class definitions change');
});
