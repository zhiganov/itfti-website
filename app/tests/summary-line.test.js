import test from 'node:test';
import assert from 'node:assert/strict';
import { summaryFirstLine } from '../src/project-view.js';

test('summaryFirstLine keeps the first non-empty line, trimmed', () => {
  assert.equal(summaryFirstLine('One line.'), 'One line.');
  assert.equal(summaryFirstLine('\n  First.  \nSecond.'), 'First.');
  assert.equal(summaryFirstLine(''), '');
  assert.equal(summaryFirstLine(undefined), '');
});
