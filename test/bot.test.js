// Testa o bot inteiro por HTTP de verdade, contra uma imitação da API do WhatsApp.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import express from 'express';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { criarFila } from '../src/fila.js';
import { atender } from '../src/mensagens.js';
import { criarServidor } from '../src/servidor.js';
import { criarWhatsApp } from '../src/whatsapp.js';

const SEGREDO = 'segredo-do-app';
const NUMERO_DO_BOT = '111';
const JOAO_SEM_NOVE = '554899990000';
const JOAO_COM_NOVE = '5548999990000';

const pasta = mkdtempSync(join(tmpdir(), 'teste-bot-'));
const arquivos = {};
const abertos = [];
let api; // o que a imitação da API recebeu
let urlDoBot;
let whatsapp;
let destinatariosAceitos;

const abrir = (app) => new Promise((ok) => {
  const servidor = app.listen(0, '127.0.0.1', () => { abertos.push(servidor); ok(`http://127.0.0.1:${servidor.address().port}`); });
});

function imitacaoDaApi() {
  const app = express();
  app.use((req, res, next) => (req.get('authorization') === 'Bearer token-certo'
    ? next()
    : res.status(401).json({ error: { code: 190, message: 'Invalid OAuth access token' } })));
  app.get('/arquivo/:id', (req, res) => { api.downloads.push(req.params.id); res.send(arquivos[req.params.id]); });
  app.post('/:numero/media', express.raw({ type: () => true, limit: '5mb' }), (req, res) => { api.envios.push(req.body); res.json({ id: 'figurinha-1' }); });
  app.post('/:numero/messages', express.json(), (req, res) => {
    if (req.body.status === 'read') { api.lidas.push(req.body.message_id); return res.json({ success: true }); }
    if (req.body.to && !destinatariosAceitos.includes(req.body.to)) {
      return res.status(400).json({ error: { code: 131030, message: 'Recipient phone number not in allowed list' } });
    }
    api.mensagens.push(req.body);
    res.json({ messages: [{ id: 'wamid.resposta' }] });
  });
  app.get('/:id', (req, res) => res.json({
    url: `http://${req.get('host')}/arquivo/${req.params.id}`,
    file_size: req.params.id === 'gigante' ? 90 * 1024 * 1024 : arquivos[req.params.id].length,
  }));
  return app;
}

before(async () => {
  arquivos.foto = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#39f' } }).jpeg().toBuffer();
  const video = join(pasta, 'v.mp4');
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine', '-t', '3', '-pix_fmt', 'yuv420p', video]);
  arquivos.video = readFileSync(video);

  whatsapp = criarWhatsApp({ token: 'token-certo', idDoNumero: NUMERO_DO_BOT, idDaConta: '222', urlDaApi: await abrir(imitacaoDaApi()) });
});
beforeEach(async () => {
  api = { downloads: [], envios: [], mensagens: [], lidas: [] };
  destinatariosAceitos = [JOAO_SEM_NOVE];
  const enfileirar = criarFila();
  urlDoBot = await abrir(criarServidor({
    segredoDoApp: SEGREDO,
    tokenDeVerificacao: 'minha-senha',
    idDoNumero: NUMERO_DO_BOT,
    aoReceber: (mensagem) => enfileirar(() => atender(whatsapp, mensagem)),
  }));
});
after(() => {
  for (const servidor of abertos) { servidor.closeAllConnections(); servidor.close(); }
  rmSync(pasta, { recursive: true, force: true });
});

let contador = 0;
const mensagemDe = (conteudo) => ({ from: JOAO_SEM_NOVE, id: `wamid.${++contador}`, timestamp: '1', ...conteudo });
const foto = (extra) => mensagemDe({ type: 'image', image: { id: 'foto', mime_type: 'image/jpeg', ...extra } });

function avisar(mensagens, { segredo = SEGREDO, numero = NUMERO_DO_BOT } = {}) {
  const corpo = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: '222', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: numero }, messages: mensagens } }] }],
  });
  return fetch(`${urlDoBot}/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${createHmac('sha256', segredo).update(corpo).digest('hex')}` },
    body: corpo,
  });
}

async function esperarRespostas(quantas) {
  const prazo = Date.now() + 30_000;
  while (api.mensagens.length < quantas) {
    if (Date.now() > prazo) assert.fail(`esperava ${quantas} resposta(s), chegaram ${api.mensagens.length}`);
    await new Promise((ok) => setTimeout(ok, 20));
  }
  return api.mensagens;
}

function webpEnviado(formulario) {
  const inicio = formulario.indexOf('RIFF');
  return formulario.subarray(inicio, inicio + 8 + formulario.readUInt32LE(inicio + 4));
}

test('a Meta consegue confirmar o endereço só com a senha certa', async () => {
  const confirmar = (senha) => fetch(`${urlDoBot}/webhook?hub.mode=subscribe&hub.challenge=12345&hub.verify_token=${senha}`);
  const certa = await confirmar('minha-senha');
  assert.equal(certa.status, 200);
  assert.equal(await certa.text(), '12345');
  assert.equal((await confirmar('errada')).status, 403);
});

test('foto vai e volta como figurinha', async () => {
  const aviso = foto();
  assert.equal((await avisar([aviso])).status, 200);
  const [resposta] = await esperarRespostas(1);
  assert.deepEqual(resposta, {
    messaging_product: 'whatsapp', recipient_type: 'individual', to: JOAO_SEM_NOVE, type: 'sticker', sticker: { id: 'figurinha-1' },
  });
  assert.deepEqual(api.lidas, [aviso.id]);
  const { width, height, format } = await sharp(webpEnviado(api.envios[0])).metadata();
  assert.deepEqual([width, height, format], [512, 512, 'webp']);
});

test('vídeo com som volta como figurinha animada', async () => {
  await avisar([mensagemDe({ type: 'video', video: { id: 'video', mime_type: 'video/mp4' } })]);
  await esperarRespostas(1);
  const { pages } = await sharp(webpEnviado(api.envios[0]), { animated: true }).metadata();
  assert.ok(pages > 1);
});

test('"corta" na legenda tira as bordas', async () => {
  await avisar([foto({ caption: 'Corta pfv' })]);
  await esperarRespostas(1);
  const pixels = await sharp(webpEnviado(api.envios[0])).ensureAlpha().raw().toBuffer();
  assert.equal(pixels[3], 255);
});

test('texto recebe a ajuda, e reação não recebe nada', async () => {
  await avisar([mensagemDe({ type: 'reaction', reaction: { emoji: '👍' } }), mensagemDe({ type: 'text', text: { body: 'oi' } })]);
  const respostas = await esperarRespostas(1);
  assert.match(respostas[0].text.body, /Me mande uma foto/);
  assert.equal(respostas.length, 1);
});

test('aviso com assinatura falsa é recusado', async () => {
  assert.equal((await avisar([foto()], { segredo: 'chute' })).status, 401);
  assert.equal((await fetch(`${urlDoBot}/webhook`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal(api.downloads.length, 0);
});

test('a mesma mensagem entregue duas vezes só é respondida uma vez', async () => {
  const repetida = foto();
  await avisar([repetida]);
  await avisar([repetida]);
  await avisar([mensagemDe({ type: 'text', text: { body: 'fim' } })]);
  const respostas = await esperarRespostas(2);
  assert.deepEqual(respostas.map((r) => r.type), ['sticker', 'text']);
});

test('mensagem para outro número da mesma conta é ignorada', async () => {
  await avisar([foto()], { numero: '999' });
  await avisar([mensagemDe({ type: 'text', text: { body: 'oi' } })]);
  assert.deepEqual((await esperarRespostas(1)).map((r) => r.type), ['text']);
});

test('acerta o nono dígito quando o número foi cadastrado de outro jeito', async () => {
  destinatariosAceitos = [JOAO_COM_NOVE];
  await avisar([foto()]);
  assert.equal((await esperarRespostas(1))[0].to, JOAO_COM_NOVE);
});

test('responde quem usa nome de usuário e chega sem telefone', async () => {
  const semTelefone = { ...foto(), from: undefined, from_user_id: 'BR.123' };
  await avisar([semTelefone]);
  const [resposta] = await esperarRespostas(1);
  assert.equal(resposta.recipient, 'BR.123');
  assert.equal('to' in resposta, false);
});

test('PDF e arquivo gigante recebem um aviso e nem são baixados', async () => {
  await avisar([
    mensagemDe({ type: 'document', document: { id: 'foto', mime_type: 'application/pdf' } }),
    mensagemDe({ type: 'document', document: { id: 'gigante', mime_type: 'video/mp4' } }),
  ]);
  const respostas = await esperarRespostas(2);
  assert.match(respostas[0].text.body, /formato/);
  assert.match(respostas[1].text.body, /20 MB/);
  assert.equal(api.downloads.length, 0);
});

test('token vencido gera uma mensagem que explica o que fazer', async () => {
  const vencido = criarWhatsApp({ token: 'velho', idDoNumero: NUMERO_DO_BOT, idDaConta: '222', urlDaApi: `http://127.0.0.1:${abertos[0].address().port}` });
  await assert.rejects(vencido.lerNumeroDoBot(), /WHATSAPP_TOKEN/);
});
