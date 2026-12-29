// Lê o corpo da resposta depois de enviada (auditoria e histórico da prescrição).
// As rotas próprias respondem com `res.json`; as genéricas do json-server, com `res.jsonp`. Os dois precisam ser observados.
/** Chama `aoTerminar(corpo)` quando a resposta termina com sucesso (status abaixo de 400). */
function capturarCorpo(res, aoTerminar) {
  let corpo;
  for (const metodo of ['json', 'jsonp']) {
    const original = res[metodo].bind(res);
    res[metodo] = (c) => { corpo = c; return original(c); };
  }
  res.on('finish', () => { if (res.statusCode < 400) aoTerminar(corpo); });
}

module.exports = { capturarCorpo };
