import { bin, install, Tunnel } from 'cloudflared';

// Dá ao bot um endereço https público enquanto ele roda no seu PC.
// Só a porta do bot fica acessível, e o endereço deixa de existir quando o bot fecha.
export async function abrirTunel(porta) {
  await install(bin, {}); // na primeira vez, baixa o programa da Cloudflare
  const tunel = Tunnel.quick(`http://127.0.0.1:${porta}`);
  process.on('exit', () => tunel.stop());
  process.on('SIGINT', () => process.exit()); // Ctrl+C

  const url = await new Promise((ok, falhou) => {
    const prazo = setTimeout(() => falhou(new Error('O túnel da Cloudflare demorou demais para abrir. Tente de novo.')), 45_000);
    let endereco;
    tunel.once('url', (valor) => { endereco = valor; });
    tunel.once('connected', () => { clearTimeout(prazo); ok(endereco); });
    tunel.once('error', falhou);
    tunel.once('exit', () => falhou(new Error('O túnel da Cloudflare não abriu. Confira a internet e tente de novo.')));
  });

  tunel.once('exit', () => {
    console.error('O túnel fechou. Rode "npm start" de novo.');
    process.exit(1);
  });
  return url;
}
