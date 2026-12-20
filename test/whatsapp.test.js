import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerCredenciais } from '../src/config.js';
import { outraFormaDoNumero } from '../src/whatsapp.js';

test('troca o celular brasileiro entre com e sem o nono dígito', () => {
  assert.equal(outraFormaDoNumero('5548999990000'), '554899990000');
  assert.equal(outraFormaDoNumero('554899990000'), '5548999990000');
  assert.equal(outraFormaDoNumero('554834330000'), null, 'telefone fixo não tem nono dígito');
  assert.equal(outraFormaDoNumero('16505551234'), null, 'número de outro país');
});

test('avisa quais campos do .env estão faltando', () => {
  assert.throws(() => lerCredenciais({ WHATSAPP_TOKEN: 'x', WABA_ID: ' ' }), /PHONE_NUMBER_ID, WABA_ID, APP_SECRET, VERIFY_TOKEN/);
});
