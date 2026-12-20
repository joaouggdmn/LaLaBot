import { config } from './config.js';
import { criarFigurinha, ehFormatoAceito, ErroParaUsuario } from './figurinha.js';

const TIPOS_DE_MIDIA = ['image', 'video', 'document'];
const TIPOS_SEM_RESPOSTA = ['reaction', 'system', 'unsupported'];

export function textoDeAjuda() {
  return [
    '*Me mande uma foto, um GIF ou um vídeo* que eu devolvo em figurinha.',
    '',
    '• Vídeo e GIF viram figurinha animada, sem som',
    `• Vídeos são cortados em ${config.segundosMaximos} segundos`,
    '• Escreva *corta* na legenda para preencher o quadrado todo, sem bordas',
    '',
    'Depois é só encaminhar a figurinha para quem você quiser.',
  ].join('\n');
}

// Decide o que fazer com a mensagem. Não envia nada, por isso é fácil de testar.
export function analisar(mensagem) {
  if (TIPOS_SEM_RESPOSTA.includes(mensagem.type)) return null;
  if (!TIPOS_DE_MIDIA.includes(mensagem.type)) return { acao: 'ajuda' };

  const midia = mensagem[mensagem.type];
  return {
    acao: 'converter',
    idDaMidia: midia.id,
    mimetype: midia.mime_type?.split(';')[0],
    cortar: /\bcorta/i.test(midia.caption ?? ''),
  };
}

export async function atender(whatsapp, mensagem) {
  const pedido = analisar(mensagem);
  if (!pedido) return;

  const contato = { telefone: mensagem.from, idDeUsuario: mensagem.from_user_id };
  if (pedido.acao === 'ajuda') {
    await whatsapp.enviarTexto(contato, textoDeAjuda());
    return;
  }

  // É só um aviso visual. Se falhar, a figurinha sai do mesmo jeito.
  whatsapp.mostrarQueEstaFazendo(mensagem.id).catch(() => {});

  let figurinha;
  try {
    figurinha = await converter(whatsapp, pedido);
  } catch (erro) {
    if (!(erro instanceof ErroParaUsuario)) console.error('Falha ao criar figurinha:', erro);
    const aviso = erro instanceof ErroParaUsuario ? erro.message : 'Não consegui fazer essa figurinha. Tenta mandar de novo?';
    await whatsapp.enviarTexto(contato, aviso);
    return;
  }
  await whatsapp.enviarFigurinha(contato, figurinha);
}

async function converter(whatsapp, { idDaMidia, mimetype, cortar }) {
  if (!ehFormatoAceito(mimetype)) {
    throw new ErroParaUsuario('Esse formato eu não consigo converter. Tenta com foto, GIF ou vídeo.');
  }
  const { url, file_size: tamanho } = await whatsapp.buscarMidia(idDaMidia);
  if (Number(tamanho) > config.tamanhoMaximoMB * 1024 * 1024) {
    throw new ErroParaUsuario(`Esse arquivo passa de ${config.tamanhoMaximoMB} MB. Tenta um menor.`);
  }
  return criarFigurinha(await whatsapp.baixar(url), mimetype, { cortar });
}
