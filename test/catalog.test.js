import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../functions/_catalog.js';

test('catálogo tiene los 3 libros con precios correctos', () => {
  assert.equal(CATALOG['ain-sof'].amountMXN, 5800);
  assert.equal(CATALOG['hermetismo-lucido'].amountMXN, 6300);
  assert.equal(CATALOG['tarot-lucido'].amountMXN, 12000);
});

test('cada libro define título, r2Key y filename', () => {
  for (const id of ['ain-sof', 'hermetismo-lucido', 'tarot-lucido']) {
    const it = CATALOG[id];
    assert.ok(it.title && it.r2Key && it.filename, `falta campo en ${id}`);
  }
});
