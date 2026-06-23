import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signToken, verifyToken } from '../functions/_token.js';

const SECRET = 'secreto-de-prueba';

test('firma y verifica ida y vuelta', async () => {
  const tok = await signToken(SECRET, 'ain-sof', 3600);
  assert.equal(await verifyToken(SECRET, tok), 'ain-sof');
});

test('rechaza token manipulado', async () => {
  const tok = await signToken(SECRET, 'ain-sof', 3600);
  const tampered = tok.slice(0, -2) + (tok.endsWith('A') ? 'B' : 'A');
  assert.equal(await verifyToken(SECRET, tampered), null);
});

test('rechaza secreto incorrecto', async () => {
  const tok = await signToken(SECRET, 'ain-sof', 3600);
  assert.equal(await verifyToken('otro-secreto', tok), null);
});

test('rechaza token expirado', async () => {
  const tok = await signToken(SECRET, 'ain-sof', -1); // ya expirado
  assert.equal(await verifyToken(SECRET, tok), null);
});

test('rechaza basura', async () => {
  assert.equal(await verifyToken(SECRET, 'no-es-un-token'), null);
  assert.equal(await verifyToken(SECRET, ''), null);
});
