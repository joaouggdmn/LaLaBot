import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import webpmux from 'node-webpmux';
import sharp from 'sharp';
import { config } from './config.js';

const executar = promisify(execFile);

// Formato que o WhatsApp exige: WebP 512x512, até 100 KB parada e 500 KB animada.
export const LADO = 512;
export const LIMITE_PARADA = 100 * 1024;
export const LIMITE_ANIMADA = 500 * 1024;

const TRANSPARENTE = { r: 0, g: 0, b: 0, alpha: 0 };

// Dizer o formato ao ffmpeg impede que um arquivo disfarçado seja lido como outra coisa.
const FORMATO_FFMPEG = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/3gpp': '3gp',
  'image/gif': 'gif',
};
const IMAGENS = ['image/jpeg', 'image/png', 'image/webp'];

// Erro cuja mensagem pode ser mostrada para quem pediu a figurinha.
export class ErroParaUsuario extends Error {}

export function ehFormatoAceito(mimetype) {
  return IMAGENS.includes(mimetype) || mimetype in FORMATO_FFMPEG;
}

export async function criarFigurinha(arquivo, mimetype, { cortar = false } = {}) {
  if (!ehFormatoAceito(mimetype)) {
    throw new ErroParaUsuario('Esse formato eu não consigo converter. Tenta com foto, GIF ou vídeo.');
  }
  const webp = IMAGENS.includes(mimetype)
    ? await converterImagem(arquivo, cortar)
    : await converterVideo(arquivo, FORMATO_FFMPEG[mimetype], cortar);
  return adicionarNomeDoPacote(webp);
}

async function converterImagem(arquivo, cortar) {
  const base = sharp(arquivo)
    .rotate() // respeita a orientação em que a foto foi tirada
    .resize(LADO, LADO, { fit: cortar ? 'cover' : 'contain', background: TRANSPARENTE });

  // Baixa a qualidade aos poucos até caber no limite.
  for (const quality of [85, 70, 55, 40, 25, 10]) {
    const webp = await base.clone().webp({ quality }).toBuffer();
    if (webp.length <= LIMITE_PARADA) return webp;
  }
  throw new ErroParaUsuario('Essa imagem ficou pesada demais para virar figurinha.');
}

async function converterVideo(arquivo, formato, cortar) {
  if (!ffmpeg || !existsSync(ffmpeg)) {
    throw new Error('ffmpeg não encontrado. Rode: node node_modules/ffmpeg-static/install.js');
  }

  const enquadrar = cortar
    ? `scale=${LADO}:${LADO}:force_original_aspect_ratio=increase,crop=${LADO}:${LADO}`
    : `scale=${LADO}:${LADO}:force_original_aspect_ratio=decrease,format=rgba,` +
      `pad=${LADO}:${LADO}:(ow-iw)/2:(oh-ih)/2:color=black@0`;

  const maximo = config.segundosMaximos;
  const tentativas = [
    { fps: 15, qualidade: 55, segundos: maximo },
    { fps: 12, qualidade: 35, segundos: maximo },
    { fps: 10, qualidade: 15, segundos: maximo },
    { fps: 8, qualidade: 5, segundos: Math.min(maximo, 5) },
    { fps: 8, qualidade: 1, segundos: Math.min(maximo, 3) },
  ];

  const pasta = await mkdtemp(join(tmpdir(), 'figurinha-'));
  try {
    const entrada = join(pasta, 'entrada');
    const saida = join(pasta, 'saida.webp');
    await writeFile(entrada, arquivo);

    for (const { fps, qualidade, segundos } of tentativas) {
      await executar(ffmpeg, [
        '-y', '-loglevel', 'error',
        '-f', formato, '-t', String(segundos), '-i', entrada,
        '-vf', `fps=${fps},${enquadrar}`,
        '-an', '-c:v', 'libwebp_anim', '-quality', String(qualidade), '-loop', '0',
        saida,
      ], { timeout: 60_000 });

      const webp = await readFile(saida);
      if (webp.length <= LIMITE_ANIMADA) return webp;
    }
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
  throw new ErroParaUsuario('Esse vídeo ficou pesado demais. Tenta um trecho mais curto.');
}

// O WhatsApp lê o nome do pacote e o autor de um JSON guardado nos metadados EXIF do WebP.
async function adicionarNomeDoPacote(webp) {
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': 'bot-figurinhas',
    'sticker-pack-name': config.nomeDoPacote,
    'sticker-pack-publisher': config.autor,
    emojis: [],
  }));
  const cabecalho = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  cabecalho.writeUInt32LE(json.length, 14);

  const imagem = new webpmux.Image();
  await imagem.load(webp);
  imagem.exif = Buffer.concat([cabecalho, json]);
  return imagem.save(null);
}
