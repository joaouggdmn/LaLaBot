import { setTimeout as esperar } from 'node:timers/promises';
import { lerCredenciais } from './config.js';
import { criarFila } from './fila.js';
import { atender } from './mensagens.js';
import { criarServidor } from './servidor.js';
import { abrirTunel } from './tunel.js';
import { criarWhatsApp } from './whatsapp.js';

async function iniciar() {
  const credenciais = lerCredenciais();
  const { porta, urlPublica, tokenDeVerificacao } = credenciais;
  const whatsapp = criarWhatsApp(credenciais);
  const enfileirar = criarFila();

  // Se o token estiver errado, é melhor descobrir agora do que na primeira foto.
  const { display_phone_number: numero } = await whatsapp.lerNumeroDoBot();

  const app = criarServidor({
    ...credenciais,
    aoReceber: (mensagem) => enfileirar(() => atender(whatsapp, mensagem)),
  });
  await new Promise((ok, falhou) => {
    app.listen(porta, urlPublica ? '0.0.0.0' : '127.0.0.1', (erro) => (erro ? falhou(erro) : ok()));
  });

  if (!urlPublica) console.log('Abrindo um endereço público para o bot...');
  const webhook = `${urlPublica ?? await abrirTunel(porta)}/webhook`;

  const apontou = await apontarWebhook(whatsapp, webhook, tokenDeVerificacao);
  if (apontou) console.log(`\nBot no ar! Mande uma foto para ${numero} no WhatsApp.`);

  console.log([
    '',
    apontou ? 'É a primeira vez? Cadastre o webhook no painel da Meta (passo 5 do README):' : 'Cadastre o webhook no painel da Meta (passo 5 do README):',
    `  Callback URL: ${webhook}`,
    '  Verify token: o mesmo VERIFY_TOKEN do seu .env',
  ].join('\n'));
}

async function apontarWebhook(whatsapp, webhook, tokenDeVerificacao) {
  // O endereço novo leva alguns segundos para funcionar no mundo todo.
  let ultimoErro;
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    await esperar(tentativa * 2000);
    try {
      await whatsapp.apontarWebhook(webhook, tokenDeVerificacao);
      return true;
    } catch (erro) {
      ultimoErro = erro;
    }
  }
  console.error(`\nNão consegui configurar o webhook sozinho. ${ultimoErro.message}`);
  return false;
}

iniciar().catch((erro) => {
  console.error(erro.code === 'EADDRINUSE' ? 'A porta já está em uso. O bot está aberto em outra janela?' : erro.message);
  process.exit(1);
});
