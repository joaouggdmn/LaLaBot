import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

// Opções do bot. As senhas ficam no arquivo .env.
export const config = {
  // Aparecem quando a pessoa toca na figurinha.
  nomeDoPacote: 'Figurinhas do bot',
  autor: 'Bot de figurinhas',

  // Vídeos mais longos são cortados neste tempo.
  segundosMaximos: 8,
  tamanhoMaximoMB: 20,

  urlDaApi: 'https://graph.facebook.com/v26.0',
};

export function lerCredenciais(env = process.env) {
  const obrigatorias = ['WHATSAPP_TOKEN', 'PHONE_NUMBER_ID', 'WABA_ID', 'APP_SECRET', 'VERIFY_TOKEN'];
  const faltando = obrigatorias.filter((nome) => !env[nome]?.trim());
  if (faltando.length) {
    throw new Error(`Falta preencher no arquivo .env: ${faltando.join(', ')}. Veja o README.`);
  }
  return {
    token: env.WHATSAPP_TOKEN.trim(),
    idDoNumero: env.PHONE_NUMBER_ID.trim(),
    idDaConta: env.WABA_ID.trim(),
    segredoDoApp: env.APP_SECRET.trim(),
    tokenDeVerificacao: env.VERIFY_TOKEN.trim(),
    urlPublica: env.URL_PUBLICA?.trim().replace(/\/+$/, '') || null,
    porta: Number(env.PORT) || 3000,
  };
}
