// Faz uma figurinha por vez, para muitos pedidos juntos não travarem o computador.
export function criarFila({ limite = 50 } = {}) {
  let ultima = Promise.resolve();
  let esperando = 0;

  return function enfileirar(tarefa) {
    if (esperando >= limite) {
      console.error('Muitos pedidos ao mesmo tempo. Um deles foi ignorado.');
      return;
    }
    esperando++;
    ultima = ultima
      .then(tarefa)
      .catch((erro) => console.error(erro.name === 'ErroDaApi' ? erro.message : erro))
      .finally(() => { esperando--; });
  };
}
