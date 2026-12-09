// Catálogos editáveis pelo sistema: listas e faixas de referência (RF-42), catálogo de medicamentos (RF-17) e clínicas (RF-41).
// Regras: edição por tela, histórico de alterações, nada é apagado (item desativado continua nos registros antigos).
const { DOMINIOS, PELAGENS, DIAGNOSTICOS, EXAMES, MEDICAMENTOS, CLINICAS, PLANILHA } = require('./dados-clinicos');
const { normalizarReferencia } = require('./arquivos');

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const agora = () => new Date().toISOString();
const hojeIso = () => new Date().toISOString().slice(0, 10);

/** Coleções editáveis e quem pode alterá-las (o administrador pode todas). */
const CATALOGOS = {
  especies: { rotulo: 'Espécie', perfis: ['admin'] },
  racas: { rotulo: 'Raça', perfis: ['admin'] },
  pelagens: { rotulo: 'Pelagem', perfis: ['admin'] },
  diagnosticos: { rotulo: 'Diagnóstico', perfis: ['admin'] },
  // observação do RF-04: professor, médico-veterinário e RT incluem exames na lista
  examesCatalogo: { rotulo: 'Exame', perfis: ['admin', 'professor', 'rt'] },
  medicamentos: { rotulo: 'Medicamento', perfis: ['admin'] },
  clinicas: { rotulo: 'Clínica', perfis: ['admin'] },
  faixasReferencia: { rotulo: 'Faixa de referência', perfis: ['admin'] },
};

const temPerfil = (u, perfis) => !!u && u.perfis.some((p) => perfis.includes(p.perfil));

/** Cria as listas novas no db.json (chamado antes de o json-server criar as rotas). Não sobrescreve nada. */
function semear(db) {
  let mudou = false;
  const lista = (nome, itens) => { if (!db[nome]) { db[nome] = itens; mudou = true; } };

  db.dominios ??= {};
  for (const [chave, valor] of Object.entries(DOMINIOS)) {
    const atual = db.dominios[chave];
    if (atual === undefined) { db.dominios[chave] = valor; mudou = true; continue; }
    // listas que ganharam itens novos (ex.: "Nova consulta", RF-05): acrescenta só o que falta
    if (['tiposAtendimento', 'vias'].includes(chave) && Array.isArray(atual)) {
      const faltam = valor.filter((v) => !atual.includes(v));
      if (faltam.length) { db.dominios[chave] = [...atual, ...faltam]; mudou = true; }
    }
  }

  lista('pelagens', PELAGENS.map((nome, i) => ({ id: i + 1, nome, racaIds: [], ativo: true })));
  // RF-49: pelagem ligada às raças (lista vazia = serve para todas as raças)
  for (const p of db.pelagens) if (!Array.isArray(p.racaIds)) { p.racaIds = []; mudou = true; }
  lista('diagnosticos', DIAGNOSTICOS.map((nome, i) => ({ id: i + 1, nome, ativo: true })));
  lista('examesCatalogo', EXAMES.map(([nome, categoria], i) => ({ id: i + 1, nome, categoria, ativo: true })));
  lista('medicamentos', MEDICAMENTOS.map(([nomeComercial, principioAtivo, classeTerapeutica, apresentacao, concentracao, unidadeConcentracao, controleEspecial], i) => ({
    id: i + 1, nomeComercial, principioAtivo, classeTerapeutica, apresentacao, concentracao, unidadeConcentracao, controleEspecial, ativo: true,
  })));
  lista('historicoListas', []);

  // RF-41: campos novos das clínicas e as clínicas do piloto que ainda não existem
  db.clinicas ??= [];
  for (const c of CLINICAS) {
    const atual = db.clinicas.find((x) => x.id === c.id);
    if (!atual) { db.clinicas.push({ ...c, telefone: '', cnpj: '', ativo: true, logoId: null, endereco: `${c.cidade}/${c.uf}` }); mudou = true; continue; }
    for (const campo of ['sigla', 'ies', 'cidade', 'uf']) if (atual[campo] === undefined) { atual[campo] = c[campo]; mudou = true; }
    if (atual.logradouro === undefined) { atual.logradouro = String(atual.endereco ?? '').split('·')[0].trim() || c.logradouro; mudou = true; }
    for (const campo of ['telefone', 'cnpj']) if (atual[campo] === undefined) { atual[campo] = ''; mudou = true; }
    if (atual.ativo === undefined) { atual.ativo = true; mudou = true; }
    if (atual.logoId === undefined) { atual.logoId = null; mudou = true; } // RF-41: logomarca
  }
  if (aplicarPlanilha(db)) mudou = true;
  return mudou;
}

/** Dados da planilha de requisitos que faltavam no banco (espécies, raças, faixas, exames e origens). Roda uma vez. */
function aplicarPlanilha(db) {
  db.config ??= {};
  if (db.config.ajustesPlanilha === PLANILHA.versao) return false;
  const proximo = (lista) => Math.max(0, ...lista.map((x) => Number(x.id)).filter(Number.isFinite)) + 1;
  const hoje = hojeIso();
  db.especies ??= []; db.racas ??= []; db.faixasReferencia ??= []; db.examesCatalogo ??= [];

  for (const e of PLANILHA.especies) {
    let especie = db.especies.find((x) => x.codigo === e.codigo || norm(x.nome) === norm(e.nome));
    if (!especie) {
      especie = { id: proximo(db.especies), codigo: e.codigo, nome: e.nome, exigeDescricao: false, ordem: proximo(db.especies), ativo: true };
      db.especies.push(especie);
    }
    for (const nome of e.racas) {
      if (!db.racas.some((r) => r.especieId === especie.id && norm(r.nome) === norm(nome))) db.racas.push({ id: proximo(db.racas), especieId: especie.id, nome, ativo: true });
    }
  }
  // "Ruminante" foi substituído por ovino, caprino e bovino; desativado (não apagado) se nenhum animal usa
  const ruminante = db.especies.find((x) => x.codigo === 'RUMINANTE');
  if (ruminante && !(db.animais ?? []).some((a) => a.especieId === ruminante.id)) ruminante.ativo = false;
  // não convencional fica por último na lista
  const naoConv = db.especies.find((x) => x.codigo === 'NAO_CONVENCIONAL');
  if (naoConv) naoConv.ordem = Math.max(...db.especies.map((x) => Number(x.ordem) || 0)) + 1;

  for (const [codigo, [fcMin, fcMax, frMin, frMax, tMin, tMax]] of Object.entries(PLANILHA.faixas)) {
    const especie = db.especies.find((x) => x.codigo === codigo);
    if (!especie) continue;
    const valores = { FC: [fcMin, fcMax], FR: [frMin, frMax], TEMP: [tMin, tMax], TPC: [1, 2] };
    for (const p of db.parametrosVitais ?? []) {
      if (!valores[p.codigo] || db.faixasReferencia.some((f) => f.especieId === especie.id && f.parametroId === p.id && !f.vigenteAte)) continue;
      db.faixasReferencia.push({ id: proximo(db.faixasReferencia), especieId: especie.id, parametroId: p.id, minimo: valores[p.codigo][0], maximo: valores[p.codigo][1], vigenteDesde: hoje, vigenteAte: null, fonte: 'Valor provisório de literatura. Validar com o corpo docente.' });
    }
  }

  for (const [nome, categoria] of PLANILHA.exames) {
    if (!db.examesCatalogo.some((x) => norm(x.nome) === norm(nome))) db.examesCatalogo.push({ id: proximo(db.examesCatalogo), nome, categoria, ativo: true });
  }

  db.dominios ??= {};
  db.dominios.origens = PLANILHA.origens;
  for (const r of db.responsaveis ?? []) if (PLANILHA.origensAntigas[r.origem]) r.origem = PLANILHA.origensAntigas[r.origem];

  db.config.ajustesPlanilha = PLANILHA.versao;
  return true;
}

function registrar(server, router) {
  const estado = () => router.db.getState();
  const recusar = (res, status, message, campos) => res.status(status).json({ message, ...(campos ? { campos } : {}) });
  const proximoId = (lista) => Math.max(0, ...lista.map((x) => Number(x.id)).filter(Number.isFinite)) + 1;

  function registrarHistorico(req, colecao, registroId, acao, antes, depois) {
    const u = req.usuario;
    router.db.get('historicoListas').push({
      id: proximoId(estado().historicoListas ?? []), colecao, registroId, acao, dataHora: agora(),
      usuario: { id: u.id, nome: u.nome }, antes: antes ?? null, depois: depois ?? null,
    }).write();
  }

  // ---- RF-42: nova versão de faixa de referência (a anterior fica no histórico, com vigência encerrada) ----
  server.post(/^\/faixasReferencia\/(\d+)\/nova-versao$/, (req, res) => {
    if (!temPerfil(req.usuario, CATALOGOS.faixasReferencia.perfis)) return recusar(res, 403, 'Apenas o administrador altera faixas de referência.');
    const db = estado();
    const atual = db.faixasReferencia.find((f) => f.id === Number(req.params[0]));
    if (!atual) return recusar(res, 404, 'Faixa não encontrada.');
    if (atual.vigenteAte) return recusar(res, 409, 'Esta faixa já foi substituída. Altere a versão vigente.');
    const minimo = Number(req.body?.minimo), maximo = Number(req.body?.maximo);
    if (!Number.isFinite(minimo) || !Number.isFinite(maximo)) return recusar(res, 422, 'Informe o mínimo e o máximo.', ['minimo', 'maximo']);
    if (minimo >= maximo) return recusar(res, 422, 'O mínimo deve ser menor que o máximo.', ['minimo']);
    const hoje = hojeIso();
    router.db.get('faixasReferencia').find({ id: atual.id }).assign({ vigenteAte: hoje }).write();
    const nova = { id: proximoId(db.faixasReferencia), especieId: atual.especieId, parametroId: atual.parametroId, minimo, maximo, vigenteDesde: hoje, vigenteAte: null, fonte: String(req.body?.fonte ?? '').trim() };
    router.db.get('faixasReferencia').push(nova).write();
    registrarHistorico(req, 'faixasReferencia', nova.id, 'nova versão', atual, nova);
    res.status(201).json(nova);
  });

  // ---- RF-17: importação em lote do catálogo (CSV; atualiza quando nome + apresentação + concentração já existem) ----
  server.post('/medicamentos/importar', (req, res) => {
    if (!temPerfil(req.usuario, CATALOGOS.medicamentos.perfis)) return recusar(res, 403, 'Apenas o administrador mantém o catálogo de medicamentos.');
    const linhas = String(req.body?.csv ?? '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
    if (linhas.length < 2) return recusar(res, 422, 'O arquivo precisa do cabeçalho e de ao menos uma linha.');
    const sep = (linhas[0].match(/;/g) ?? []).length >= (linhas[0].match(/,/g) ?? []).length ? ';' : ',';
    const dividir = (l) => { const s = []; let atual = '', aspas = false; for (const ch of l) { if (ch === '"') aspas = !aspas; else if (ch === sep && !aspas) { s.push(atual); atual = ''; } else atual += ch; } s.push(atual); return s.map((x) => x.trim()); };
    const cab = dividir(linhas[0]).map(norm);
    const col = (nome) => cab.indexOf(norm(nome));
    const obrig = ['nomeComercial', 'principioAtivo', 'apresentacao', 'concentracao', 'unidadeConcentracao'];
    const ausentes = obrig.filter((c) => col(c) < 0);
    if (ausentes.length) return recusar(res, 422, `Colunas obrigatórias ausentes: ${ausentes.join(', ')}. Use: nomeComercial;principioAtivo;classeTerapeutica;apresentacao;concentracao;unidadeConcentracao;controleEspecial`);

    const resultado = { incluidos: 0, atualizados: 0, erros: [] };
    linhas.slice(1).forEach((linha, i) => {
      const v = dividir(linha);
      const pega = (c) => (col(c) >= 0 ? v[col(c)] ?? '' : '');
      const concentracao = Number(pega('concentracao').replace(',', '.'));
      const item = {
        nomeComercial: pega('nomeComercial'), principioAtivo: pega('principioAtivo'), classeTerapeutica: pega('classeTerapeutica'),
        apresentacao: pega('apresentacao'), concentracao, unidadeConcentracao: pega('unidadeConcentracao'),
        controleEspecial: ['sim', 's', 'true', '1', 'x'].includes(norm(pega('controleEspecial'))), ativo: true,
      };
      const falta = obrig.filter((c) => c === 'concentracao' ? !(concentracao > 0) : !item[c]);
      if (falta.length) { resultado.erros.push({ linha: i + 2, motivo: `Faltou ou inválido: ${falta.join(', ')}` }); return; }
      const db = estado();
      const existente = db.medicamentos.find((m) => norm(m.nomeComercial) === norm(item.nomeComercial) && norm(m.apresentacao) === norm(item.apresentacao) && m.concentracao === item.concentracao);
      if (existente) {
        router.db.get('medicamentos').find({ id: existente.id }).assign(item).write();
        registrarHistorico(req, 'medicamentos', existente.id, 'alteração (importação)', existente, { ...existente, ...item });
        resultado.atualizados++;
      } else {
        const novo = { id: proximoId(db.medicamentos), ...item };
        router.db.get('medicamentos').push(novo).write();
        registrarHistorico(req, 'medicamentos', novo.id, 'inclusão (importação)', null, novo);
        resultado.incluidos++;
      }
    });
    res.json(resultado);
  });

  // ---- busca de medicamentos por nome ou princípio ativo, sem acento (RF-17) ----
  server.get('/medicamentos/busca', (req, res) => {
    const q = norm(req.query.q);
    const lista = estado().medicamentos.filter((m) => m.ativo !== false && (!q || norm(m.nomeComercial).includes(q) || norm(m.principioAtivo).includes(q)));
    res.json(lista.sort((a, b) => norm(a.nomeComercial).localeCompare(norm(b.nomeComercial))).slice(0, 30));
  });

  // ---- validação, permissão e histórico das coleções editáveis ----
  server.use((req, res, next) => {
    const [, colecao, idPath, extra] = req.path.split('/');
    const cat = CATALOGOS[colecao];
    if (!cat || extra || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    if (!temPerfil(req.usuario, cat.perfis)) return recusar(res, 403, `Você não tem permissão para alterar: ${cat.rotulo.toLowerCase()}.`);
    if (req.method === 'DELETE') return recusar(res, 409, 'Itens de lista não são apagados, para não sumirem dos registros antigos. Desative o item.');

    const db = estado();
    const lista = db[colecao] ?? [];
    const antes = idPath ? lista.find((x) => String(x.id) === idPath) : null;
    if (idPath && !antes) return recusar(res, 404, `${cat.rotulo} não encontrado(a).`);
    const corpo = req.method === 'PATCH' ? { ...antes, ...req.body } : { ...req.body };
    const outros = lista.filter((x) => String(x.id) !== String(idPath ?? ''));

    if (colecao === 'faixasReferencia') {
      if (req.method !== 'POST') return recusar(res, 409, 'Faixas não são editadas: crie uma nova versão (a anterior fica no histórico).');
      const minimo = Number(corpo.minimo), maximo = Number(corpo.maximo);
      if (!db.especies.some((e) => e.id === Number(corpo.especieId))) return recusar(res, 422, 'Espécie inválida.', ['especieId']);
      if (!db.parametrosVitais.some((p) => p.id === Number(corpo.parametroId))) return recusar(res, 422, 'Parâmetro inválido.', ['parametroId']);
      if (!Number.isFinite(minimo) || !Number.isFinite(maximo) || minimo >= maximo) return recusar(res, 422, 'Informe mínimo menor que o máximo.', ['minimo']);
      if (lista.some((f) => f.especieId === Number(corpo.especieId) && f.parametroId === Number(corpo.parametroId) && !f.vigenteAte)) {
        return recusar(res, 409, 'Já existe faixa vigente para esta espécie e parâmetro. Crie uma nova versão dela.');
      }
      Object.assign(corpo, { especieId: Number(corpo.especieId), parametroId: Number(corpo.parametroId), minimo, maximo, vigenteDesde: hojeIso(), vigenteAte: null, fonte: String(corpo.fonte ?? '').trim() });
    } else if (colecao === 'medicamentos') {
      for (const c of ['nomeComercial', 'principioAtivo', 'apresentacao', 'unidadeConcentracao']) corpo[c] = String(corpo[c] ?? '').trim();
      corpo.classeTerapeutica = String(corpo.classeTerapeutica ?? '').trim();
      corpo.concentracao = Number(corpo.concentracao);
      const falta = ['nomeComercial', 'principioAtivo', 'apresentacao', 'unidadeConcentracao'].filter((c) => !corpo[c]);
      if (!(corpo.concentracao > 0)) falta.push('concentracao');
      if (falta.length) return recusar(res, 422, 'Preencha nome comercial, princípio ativo, apresentação e concentração.', falta);
      if (outros.some((m) => norm(m.nomeComercial) === norm(corpo.nomeComercial) && norm(m.apresentacao) === norm(corpo.apresentacao) && m.concentracao === corpo.concentracao)) {
        return recusar(res, 409, 'Este medicamento já está no catálogo.', ['nomeComercial']);
      }
      corpo.controleEspecial = !!corpo.controleEspecial;
    } else if (colecao === 'clinicas') {
      for (const c of ['nome', 'ies', 'logradouro', 'cidade', 'uf', 'sigla', 'telefone', 'cnpj']) corpo[c] = String(corpo[c] ?? '').trim();
      corpo.uf = corpo.uf.toUpperCase(); corpo.sigla = corpo.sigla.toUpperCase();
      const falta = ['nome', 'ies', 'cidade', 'uf', 'sigla'].filter((c) => !corpo[c]);
      if (falta.length) return recusar(res, 422, 'Preencha nome, IES, cidade, UF e sigla.', falta);
      if (!/^[A-Z]{2,5}$/.test(corpo.sigla)) return recusar(res, 422, 'A sigla deve ter de 2 a 5 letras (usada no número do atendimento).', ['sigla']);
      if (antes && antes.sigla && antes.sigla !== corpo.sigla && (db.atendimentos ?? []).some((a) => a.clinicaId === antes.id)) {
        return recusar(res, 409, 'A sigla não pode mudar depois que a clínica tem atendimentos (ela faz parte do número).', ['sigla']);
      }
      if (outros.some((c) => c.sigla === corpo.sigla)) return recusar(res, 409, 'Já existe clínica com esta sigla.', ['sigla']);
      // RF-41: logomarca (opcional), usada no cabeçalho das receitas e do prontuário
      const logo = normalizarReferencia(db, corpo.logoId, 'logo');
      if (logo.erro) return recusar(res, 422, logo.erro, ['logoId']);
      corpo.logoId = logo.valor;
      corpo.endereco = [corpo.logradouro, `${corpo.cidade}/${corpo.uf}`].filter(Boolean).join(' · ');
      if (req.method === 'POST') corpo.id = corpo.sigla.toLowerCase();
      if (req.method === 'POST' && lista.some((c) => c.id === corpo.id)) return recusar(res, 409, 'Já existe clínica com esta sigla.', ['sigla']);
    } else {
      // listas simples: nome obrigatório e único (raça: única dentro da espécie)
      corpo.nome = String(corpo.nome ?? '').trim();
      if (!corpo.nome) return recusar(res, 422, 'Informe o nome.', ['nome']);
      if (colecao === 'racas') {
        corpo.especieId = Number(corpo.especieId);
        if (!db.especies.some((e) => e.id === corpo.especieId)) return recusar(res, 422, 'Escolha a espécie da raça.', ['especieId']);
      }
      const mesmoEscopo = (x) => colecao !== 'racas' || x.especieId === corpo.especieId;
      if (outros.some((x) => mesmoEscopo(x) && norm(x.nome) === norm(corpo.nome))) return recusar(res, 409, `${cat.rotulo} já cadastrado(a).`, ['nome']);
      if (colecao === 'especies') {
        corpo.codigo = String(corpo.codigo ?? '').trim().toUpperCase() || norm(corpo.nome).replace(/[^a-z]/g, '').slice(0, 6).toUpperCase();
        corpo.ordem = Number(corpo.ordem) || proximoId(lista);
        corpo.exigeDescricao = !!corpo.exigeDescricao;
      }
      if (colecao === 'examesCatalogo') corpo.categoria = String(corpo.categoria ?? '').trim() || 'Outros';
      if (colecao === 'pelagens') {
        const ids = Array.isArray(corpo.racaIds) ? corpo.racaIds.map(Number) : [];
        if (ids.some((id) => !db.racas.some((r) => r.id === id))) return recusar(res, 422, 'Raça inválida na pelagem.', ['racaIds']);
        corpo.racaIds = [...new Set(ids)];
      }
    }

    corpo.ativo = corpo.ativo !== false;
    if (req.method === 'POST' && corpo.id === undefined) corpo.id = proximoId(lista);
    if (idPath) corpo.id = antes.id;
    req.body = corpo;
    if (req.method === 'PATCH') req.method = 'PUT';

    const acao = !antes ? 'inclusão' : antes.ativo !== false && corpo.ativo === false ? 'desativação' : antes.ativo === false && corpo.ativo ? 'reativação' : 'alteração';
    registrarHistorico(req, colecao, corpo.id, acao, antes, corpo);
    next();
  });
}

module.exports = { semear, registrar, CATALOGOS };
