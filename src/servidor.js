import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';

// A Meta assina cada aviso com a chave secreta do app. Sem conferir a assinatura,
// qualquer um que descobrisse o endereço poderia fingir ser o WhatsApp.
export function assinaturaConfere(corpo, assinatura, segredoDoApp) {
  const esperada = Buffer.from(`sha256=${createHmac('sha256', segredoDoApp).update(corpo).digest('hex')}`);
  const recebida = Buffer.from(assinatura ?? '');
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

export function criarServidor({ segredoDoApp, tokenDeVerificacao, idDoNumero, aoReceber }) {
  const app = express();
  app.disable('x-powered-by');
  const jaRecebidas = new Set();

  // A Meta chama este endereço uma vez, para confirmar que ele é seu.
  app.get('/webhook', (req, res) => {
    const confere = req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === tokenDeVerificacao;
    if (!confere) return res.sendStatus(403);
    res.type('text/plain').send(String(req.query['hub.challenge']));
  });

  // E este a cada mensagem. A assinatura é feita sobre os bytes originais, por isso o corpo chega cru.
  app.post('/webhook', express.raw({ type: () => true, limit: '5mb' }), (req, res) => {
    const corpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!assinaturaConfere(corpo, req.get('x-hub-signature-256'), segredoDoApp)) return res.sendStatus(401);

    const aviso = JSON.parse(corpo);
    res.sendStatus(200); // responde logo, senão a Meta manda a mesma mensagem de novo

    const mudancas = (aviso.entry ?? []).flatMap((entrada) => entrada.changes ?? []);
    for (const { field, value } of mudancas) {
      if (field !== 'messages' || value?.metadata?.phone_number_id !== idDoNumero) continue;

      for (const { status, errors } of value.statuses ?? []) {
        if (status === 'failed') console.error('O WhatsApp não entregou uma mensagem:', errors?.[0]?.title ?? 'motivo não informado');
      }
      for (const mensagem of value.messages ?? []) {
        if (jaRecebidas.has(mensagem.id)) continue;
        jaRecebidas.add(mensagem.id);
        if (jaRecebidas.size > 1000) jaRecebidas.delete(jaRecebidas.values().next().value);
        aoReceber(mensagem);
      }
    }
  });

  return app;
}
