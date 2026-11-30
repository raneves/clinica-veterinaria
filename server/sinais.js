// RF-42 v1.1: classificação de sinais vitais contra a faixa de referência da espécie (equivale a f_classifica_sinal).
const PARAMETROS = { fc: 'FC', fr: 'FR', temp: 'TEMP', tpc: 'TPC' };

/** NORMAL, ABAIXO, ACIMA ou SEM_REFERENCIA. */
function classificar(db, especieId, codigo, valor) {
  const parametro = db.parametrosVitais.find((p) => p.codigo === codigo);
  const faixa = parametro && db.faixasReferencia.find((f) => f.especieId === especieId && f.parametroId === parametro.id && !f.vigenteAte);
  if (!faixa || typeof valor !== 'number') return { estado: 'SEM_REFERENCIA', minimo: null, maximo: null };
  const estado = valor < faixa.minimo ? 'ABAIXO' : valor > faixa.maximo ? 'ACIMA' : 'NORMAL';
  return { estado, minimo: faixa.minimo, maximo: faixa.maximo };
}

function registrar(server, router) {
  server.get('/sinais-vitais/classificar', (req, res) => {
    const db = router.db.getState();
    res.json(classificar(db, Number(req.query.especieId), String(req.query.parametro ?? ''), Number(req.query.valor)));
  });

  // sinais vitais do último atendimento que os registrou, já classificados
  server.get(/^\/animais\/(\d+)\/sinais-vitais$/, (req, res) => {
    const db = router.db.getState();
    const animal = db.animais.find((a) => a.id === Number(req.params[0]));
    if (!animal) return res.status(404).json({ message: 'Paciente não encontrado.' });
    const atendimento = db.atendimentos
      .filter((a) => a.animalId === animal.id && a.sinaisVitais && Object.values(a.sinaisVitais).some((v) => typeof v === 'number'))
      .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id)[0];
    if (!atendimento) return res.json({ atendimento: null, itens: [] });
    const itens = Object.entries(PARAMETROS).map(([campo, codigo]) => {
      const parametro = db.parametrosVitais.find((p) => p.codigo === codigo);
      const valor = atendimento.sinaisVitais[campo];
      return { codigo, nome: parametro.nome, unidade: parametro.unidade, casasDecimais: parametro.casasDecimais, valor: typeof valor === 'number' ? valor : null,
        ...(typeof valor === 'number' ? classificar(db, animal.especieId, codigo, valor) : { estado: null, minimo: null, maximo: null }) };
    });
    res.json({ atendimento: { id: atendimento.id, numero: atendimento.numero, data: atendimento.data }, itens });
  });
}

module.exports = { registrar, classificar };
