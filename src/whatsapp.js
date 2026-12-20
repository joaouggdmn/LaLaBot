import { config } from './config.js';

const NUMERO_FORA_DA_LISTA = 131030;

const DICAS = {
  190: 'O token venceu ou está errado. Gere outro no painel da Meta e atualize o WHATSAPP_TOKEN no .env.',
  100: 'Confira o PHONE_NUMBER_ID e o WABA_ID no .env. É fácil trocar um pelo outro.',
  [NUMERO_FORA_DA_LISTA]: 'Cadastre o número dessa pessoa na lista de destinatários do número de teste.',
  131047: 'Já passaram 24 horas desde a última mensagem da pessoa. Ela precisa escrever de novo.',
};

export class ErroDaApi extends Error {
  constructor(erro, status) {
    super([`API do WhatsApp: ${erro?.message ?? `erro ${status}`}`, DICAS[erro?.code]].filter(Boolean).join('\n  -> '));
    this.name = 'ErroDaApi';
    this.codigo = erro?.code;
  }
}

// O mesmo celular brasileiro pode aparecer com ou sem o nono dígito.
export function outraFormaDoNumero(numero = '') {
  const [, ddd, nove, resto] = numero.match(/^55(\d{2})(9?)([6-9]\d{7})$/) ?? [];
  if (!ddd) return null;
  return nove ? `55${ddd}${resto}` : `55${ddd}9${resto}`;
}

export function criarWhatsApp({ token, idDoNumero, idDaConta, urlDaApi = config.urlDaApi }) {
  const numerosQueFuncionam = new Map();

  async function pedir(url, opcoes = {}) {
    const resposta = await fetch(url, {
      ...opcoes,
      headers: { Authorization: `Bearer ${token}`, ...opcoes.headers },
      signal: AbortSignal.timeout(60_000),
    }).catch((causa) => {
      throw new Error('Não consegui falar com a API do WhatsApp. Confira a internet e tente de novo.', { cause: causa });
    });
    if (!resposta.ok) {
      const corpo = await resposta.json().catch(() => null);
      throw new ErroDaApi(corpo?.error, resposta.status);
    }
    return resposta;
  }

  const ler = async (caminho) => (await pedir(`${urlDaApi}/${caminho}`)).json();

  const postar = async (caminho, corpo) => (await pedir(`${urlDaApi}/${caminho}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  })).json();

  async function enviar({ telefone, idDeUsuario }, conteudo) {
    const mandarPara = (destino) =>
      postar(`${idDoNumero}/messages`, { messaging_product: 'whatsapp', recipient_type: 'individual', ...destino, ...conteudo });

    // Quem usa nome de usuário no WhatsApp pode chegar sem telefone, só com um código.
    if (!telefone) return mandarPara({ recipient: idDeUsuario });

    const destino = numerosQueFuncionam.get(telefone) ?? telefone;
    try {
      return await mandarPara({ to: destino });
    } catch (erro) {
      const outra = outraFormaDoNumero(destino);
      if (erro.codigo !== NUMERO_FORA_DA_LISTA || !outra) throw erro;
      const resposta = await mandarPara({ to: outra });
      numerosQueFuncionam.set(telefone, outra); // da próxima vez, acerta de primeira
      return resposta;
    }
  }

  return {
    enviarTexto: (contato, texto) => enviar(contato, { type: 'text', text: { body: texto } }),

    async enviarFigurinha(contato, webp) {
      const formulario = new FormData();
      formulario.append('messaging_product', 'whatsapp');
      formulario.append('type', 'image/webp');
      formulario.append('file', new Blob([webp], { type: 'image/webp' }), 'figurinha.webp');
      const envio = await pedir(`${urlDaApi}/${idDoNumero}/media`, { method: 'POST', body: formulario });
      const { id } = await envio.json();
      return enviar(contato, { type: 'sticker', sticker: { id } });
    },

    buscarMidia: (id) => ler(`${id}?phone_number_id=${idDoNumero}`),

    async baixar(url) {
      return Buffer.from(await (await pedir(url)).arrayBuffer());
    },

    // Marca a mensagem como lida e mostra "digitando..." enquanto a figurinha é feita.
    mostrarQueEstaFazendo: (idDaMensagem) => postar(`${idDoNumero}/messages`, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: idDaMensagem,
      typing_indicator: { type: 'text' },
    }),

    lerNumeroDoBot: () => ler(`${idDoNumero}?fields=display_phone_number,verified_name`),

    // Diz para a Meta em qual endereço entregar as mensagens.
    apontarWebhook: (url, tokenDeVerificacao) => postar(`${idDaConta}/subscribed_apps`, {
      override_callback_uri: url,
      verify_token: tokenDeVerificacao,
    }),
  };
}
