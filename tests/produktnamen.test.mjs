import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('index.html verwendet die aktuellen Produktnamen', () => {
  const text = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(text.includes('Lumi'));
  assert.ok(!text.includes('>Miro<'));
  assert.ok(text.includes('Miro-Windows-x64.zip'));
});

test('miro/index.html verwendet die aktuellen Produktnamen', () => {
  const text = readFileSync(new URL('../miro/index.html', import.meta.url), 'utf8');
  assert.ok(text.includes('Lumi'));
  assert.ok(!text.includes('Miro ·'));
});
