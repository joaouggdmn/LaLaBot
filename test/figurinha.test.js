import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { criarFigurinha, ErroParaUsuario, LADO, LIMITE_ANIMADA, LIMITE_PARADA } from '../src/figurinha.js';

const pasta = mkdtempSync(join(tmpdir(), 'teste-figurinha-'));
after(() => rmSync(pasta, { recursive: true, force: true }));

const FOLGA_DO_NOME = 1024; // o nome do pacote entra depois da compressão

function gerar(arquivo, filtro, segundos, extras = []) {
  const caminho = join(pasta, arquivo);
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', filtro, '-t', String(segundos), ...extras, caminho]);
  return readFileSync(caminho);
}

const foto = (largura, altura) =>
  sharp({ create: { width: largura, height: altura, channels: 3, background: '#e33' } }).jpeg().toBuffer();

test('foto deitada vira 512x512 com borda transparente', async () => {
  const webp = await criarFigurinha(await foto(1600, 900), 'image/jpeg');
  const { width, height, format } = await sharp(webp).metadata();
  assert.deepEqual([width, height, format], [LADO, LADO, 'webp']);

  const { data } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(data[3], 0, 'o canto deveria ser transparente');
});

test('"corta" preenche o quadrado inteiro', async () => {
  const webp = await criarFigurinha(await foto(1600, 900), 'image/jpeg', { cortar: true });
  const { data } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(data[3], 255);
});

test('foto muito detalhada ainda cabe em 100 KB', async () => {
  const ruido = await sharp({ create: { width: 2000, height: 2000, channels: 3, background: '#777', noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).jpeg().toBuffer();
  const webp = await criarFigurinha(ruido, 'image/jpeg');
  assert.ok(webp.length <= LIMITE_PARADA + FOLGA_DO_NOME, `ficou com ${webp.length} bytes`);
});

test('o nome do pacote vai junto na figurinha', async () => {
  const webp = await criarFigurinha(await foto(300, 300), 'image/jpeg');
  assert.ok(webp.includes('sticker-pack-name'));
});

test('vídeo vira figurinha animada dentro do limite', async () => {
  const video = gerar('v.mp4', 'testsrc2=size=1280x720:rate=30', 12, ['-pix_fmt', 'yuv420p']);
  const webp = await criarFigurinha(video, 'video/mp4');
  const { width, pageHeight, pages, delay } = await sharp(webp, { animated: true }).metadata();
  assert.deepEqual([width, pageHeight], [LADO, LADO]);
  assert.ok(pages > 1, 'deveria ter vários quadros');
  assert.ok(delay.reduce((a, b) => a + b, 0) <= 8200, 'deveria ser cortado em 8 segundos');
  assert.ok(webp.length <= LIMITE_ANIMADA + FOLGA_DO_NOME, `ficou com ${webp.length} bytes`);
});

test('GIF também vira figurinha animada', async () => {
  const gif = gerar('g.gif', 'testsrc=size=320x240:rate=10', 2);
  const { pages } = await sharp(await criarFigurinha(gif, 'image/gif'), { animated: true }).metadata();
  assert.ok(pages > 1);
});

test('formato não aceito gera um erro que a pessoa entende', async () => {
  await assert.rejects(criarFigurinha(Buffer.from('x'), 'application/pdf'), ErroParaUsuario);
});
