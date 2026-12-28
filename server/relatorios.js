// Relatórios e indicadores (RF-32 a RF-38), calculados a partir dos atendimentos registrados.
// Indicadores são agregados e não trazem dados pessoais de responsáveis (RNF-15). O relatório por aluno (portfólio, RF-37)
// mostra só os atendimentos do próprio aluno; coordenação, professor e administrador escolhem o aluno.
// Filtros comuns: clinicaId (vazio = todas as clínicas do usuário), de e ate (data do atendimento, yyyy-MM-dd), especieId.
const { semAcentoTrim } = require('./texto');
const { hojeIso } = require('./datas');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const texto = (v) => String(v ?? '').trim();
const norm = semAcentoTrim;
const horasEntre = (de, ate) => (Date.parse(ate) - Date.parse(de)) / 3_600_000;
const pct = (parte, total) => (total ? Math.round((parte / total) * 1000) / 10 : null);

/** Quem vê cada relatório (perfil na clínica ativa). */
const ACESSO = {
  indicadores: ['coord', 'pesquisador', 'admin', 'rt'],
  origem: ['coord', 'admin', 'rt'],
  docente: ['coord', 'admin', 'rt'],
  aluno: ['aluno', 'coord', 'professor', 'rt', 'admin'],
};

/** Conta ocorrências e devolve [{ rotulo, valor }] em ordem decrescente. */
function contar(itens, chave) {
  const m = new Map();
  for (const i of itens) {
    const k = chave(i);
    if (k === null || k === undefined || k === '') continue;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor || String(a.rotulo).localeCompare(String(b.rotulo)));
}

/** Diagnóstico principal (RF-14); nos atendimentos antigos, o diagnóstico registrado. */
function diagnosticoDe(a) {
  const d = a.diagnosticoPrincipal ?? {};
  if (texto(d.nome)) return texto(d.nome);
  if (texto(d.suspeita)) return `${texto(d.suspeita)} (suspeita)`;
  return a.diagnosticoPrincipal && Object.keys(a.diagnosticoPrincipal).length ? '' : texto(a.diagnostico);
}

function registrar(server, router, { usuarios }) {
  const estado = () => router.db.getState();
  const recusar = (res, status, message) => res.status(status).json({ message });
  const permitido = (req, relatorio) => ACESSO[relatorio].includes(req.perfilAtivo);

  /** Clínicas que o usuário pode consultar: o administrador vê todas; os demais, as clínicas em que atuam. */
  function clinicasDoUsuario(req) {
    const u = usuarios.find((x) => x.id === req.usuario.id);
    const todas = estado().clinicas ?? [];
    return req.perfilAtivo === 'admin' ? todas.map((c) => c.id) : todas.filter((c) => u?.perfis.some((p) => p.clinicaId === c.id)).map((c) => c.id);
  }

  /** Atendimentos dentro dos filtros. Recusa clínica fora do alcance do usuário. */
  function filtrar(req) {
    const db = estado();
    const permitidas = clinicasDoUsuario(req);
    const clinicaId = texto(req.query.clinicaId);
    if (clinicaId && !permitidas.includes(clinicaId)) return { erro: 'Você não tem acesso aos dados desta clínica.' };
    const clinicas = clinicaId ? [clinicaId] : permitidas;
    const de = texto(req.query.de), ate = texto(req.query.ate);
    const especieId = Number(req.query.especieId) || null;
    const animais = new Map(db.animais.map((a) => [a.id, a]));
    const lista = db.atendimentos.filter((a) => {
      if (!clinicas.includes(a.clinicaId)) return false;
      if (de && a.data < de) return false;
      if (ate && a.data > ate) return false;
      if (especieId && animais.get(a.animalId)?.especieId !== especieId) return false;
      return true;
    });
    return { lista, animais, db, filtro: { clinicaId: clinicaId || null, clinicas, de: de || null, ate: ate || null, especieId } };
  }

  const especieDe = (animal) => animal?.especieDescricao || animal?.especie || 'Não informada';

  // ---------- RF-32: produção clínica ----------
  server.get('/relatorios/producao', (req, res) => {
    if (!permitido(req, 'indicadores')) return recusar(res, 403, 'Relatório disponível para coordenação, pesquisador e administrador.');
    const f = filtrar(req);
    if (f.erro) return recusar(res, 403, f.erro);
    const { lista, animais, db } = f;
    const responsaveis = new Map(db.responsaveis.map((r) => [r.id, r]));
    const municipio = (a) => { const r = responsaveis.get(animais.get(a.animalId)?.responsavelId); return r ? `${r.municipio}/${r.uf}` : 'Não informado'; };
    const porMes = contar(lista, (a) => a.data.slice(0, 7)).sort((a, b) => a.rotulo.localeCompare(b.rotulo))
      .map(({ rotulo, valor }) => ({ chave: rotulo, rotulo: `${MESES[Number(rotulo.slice(5, 7)) - 1]}/${rotulo.slice(0, 4)}`, valor }));
    const clinicas = new Map(db.clinicas.map((c) => [c.id, c.nome]));
    res.json({
      filtro: f.filtro,
      total: lista.length,
      pacientes: new Set(lista.map((a) => a.animalId)).size,
      validados: lista.filter((a) => a.status === 'Validado').length,
      porMes,
      porEspecie: contar(lista, (a) => especieDe(animais.get(a.animalId))),
      porMunicipio: contar(lista, municipio),
      porTipo: contar(lista, (a) => a.tipo),
      porClinica: contar(lista, (a) => clinicas.get(a.clinicaId) ?? a.clinicaId),
    });
  });

  // ---------- RF-33: diagnósticos mais frequentes e medicamentos mais prescritos ----------
  server.get('/relatorios/clinicos', (req, res) => {
    if (!permitido(req, 'indicadores')) return recusar(res, 403, 'Relatório disponível para coordenação, pesquisador e administrador.');
    const f = filtrar(req);
    if (f.erro) return recusar(res, 403, f.erro);
    const { lista, db } = f;
    const ids = new Set(lista.map((a) => a.id));
    const chaveAntiga = new Set(lista.map((a) => `${a.animalId}|${a.data}`));
    // itens assinados (ou antigos, sem situação) dos atendimentos filtrados; rascunho não conta
    const itens = db.prescricoes.filter((p) => p.situacao !== 'Rascunho' && (p.atendimentoId ? ids.has(p.atendimentoId) : chaveAntiga.has(`${p.animalId}|${p.data}`)));
    const catalogo = db.medicamentos ?? [];
    const med = (p) => catalogo.find((m) => m.id === p.medicamentoId) ?? catalogo.find((m) => norm(m.principioAtivo) === norm(p.principioAtivo));
    const diagnosticos = lista.map(diagnosticoDe);
    res.json({
      filtro: f.filtro,
      atendimentos: lista.length,
      comDiagnostico: diagnosticos.filter(Boolean).length,
      itensPrescritos: itens.length,
      diagnosticos: contar(diagnosticos, (d) => d).slice(0, 15),
      principiosAtivos: contar(itens, (p) => texto(p.principioAtivo) || texto(p.medicamento)).slice(0, 15),
      classes: contar(itens, (p) => texto(med(p)?.classeTerapeutica) || 'Sem classe no catálogo').slice(0, 15),
      controleEspecial: itens.filter((p) => p.controleEspecial || p.receita === 'Controle especial').length,
    });
  });

  // ---------- RF-34: taxa de retorno e adesão ao tratamento ----------
  server.get('/relatorios/acompanhamento', (req, res) => {
    if (!permitido(req, 'indicadores')) return recusar(res, 403, 'Relatório disponível para coordenação, pesquisador e administrador.');
    const f = filtrar(req);
    if (f.erro) return recusar(res, 403, f.erro);
    const { lista, db } = f;
    const hoje = hojeIso();
    const previstos = lista.filter((a) => a.retornoPrevisto);
    const realizados = previstos.filter((a) => db.atendimentos.some((x) => x.atendimentoOrigemId === a.id));
    const vencidos = previstos.filter((a) => a.retornoPrevisto < hoje);
    const naoRealizados = vencidos.filter((a) => !realizados.includes(a));
    const retornos = lista.filter((a) => a.tipo === 'Retorno');
    const comAdesao = retornos.filter((a) => texto(a.retorno?.adesao));
    const ordem = db.dominios?.adesoes ?? ['Total', 'Parcial', 'Não aderiu'];
    const adesao = ordem.map((rotulo) => ({ rotulo, valor: comAdesao.filter((a) => a.retorno.adesao === rotulo).length }));
    res.json({
      filtro: f.filtro,
      retornosPrevistos: previstos.length,
      retornosRealizados: realizados.length,
      retornosNaoRealizados: naoRealizados.length,
      retornosAguardando: previstos.length - realizados.length - naoRealizados.length,
      // taxa de retorno = realizados ÷ previstos (RF-34)
      taxaRetorno: pct(realizados.length, previstos.length),
      retornos: retornos.length,
      retornosComAdesao: comAdesao.length,
      adesao: adesao.map((x) => ({ ...x, percentual: pct(x.valor, comAdesao.length) })),
      taxaAdesaoTotal: pct(adesao.find((x) => x.rotulo === 'Total')?.valor ?? 0, comAdesao.length),
      motivosNaoAdesao: contar(comAdesao.filter((a) => a.retorno.adesao !== 'Total'), (a) => texto(a.retorno.motivoAdesao)).slice(0, 10),
      desfechos: contar(retornos, (a) => texto(a.retorno?.desfecho)),
    });
  });

  // ---------- RF-35: casos disponíveis para pesquisa e ensino (só com TCLE e a autorização correspondente) ----------
  server.get('/relatorios/academico', (req, res) => {
    if (!permitido(req, 'indicadores')) return recusar(res, 403, 'Relatório disponível para coordenação, pesquisador e administrador.');
    const f = filtrar(req);
    if (f.erro) return recusar(res, 403, f.erro);
    const { lista, animais } = f;
    const casos = [...new Set(lista.map((a) => a.animalId))].map((id) => animais.get(id)).filter(Boolean);
    const tcle = casos.filter((a) => a.consentimento?.tcle);
    const pesquisa = tcle.filter((a) => a.consentimento.pesquisa);
    const ensino = tcle.filter((a) => a.consentimento.ensino);
    const validadosDe = (grupo) => { const ids = new Set(grupo.map((a) => a.id)); return lista.filter((a) => ids.has(a.animalId) && a.status === 'Validado').length; };
    const especies = [...new Set(casos.map(especieDe))].sort();
    res.json({
      filtro: f.filtro,
      casos: casos.length,
      comTcle: tcle.length,
      semTcle: casos.length - tcle.length,
      pesquisa: pesquisa.length,
      ensino: ensino.length,
      atendimentosValidadosPesquisa: validadosDe(pesquisa),
      atendimentosValidadosEnsino: validadosDe(ensino),
      porEspecie: especies.map((rotulo) => ({
        rotulo, casos: casos.filter((a) => especieDe(a) === rotulo).length,
        pesquisa: pesquisa.filter((a) => especieDe(a) === rotulo).length, ensino: ensino.filter((a) => especieDe(a) === rotulo).length,
      })),
    });
  });

  // ---------- RF-36: como os responsáveis conheceram a clínica, por período e município (sem dados pessoais) ----------
  server.get('/relatorios/origem', (req, res) => {
    if (!permitido(req, 'origem')) return recusar(res, 403, 'Relatório disponível para coordenação, marketing e administrador.');
    const f = filtrar(req);
    if (f.erro) return recusar(res, 403, f.erro);
    const { lista, animais, db } = f;
    // cada responsável conta uma vez: os que tiveram atendimento no período
    const ids = new Set(lista.map((a) => animais.get(a.animalId)?.responsavelId).filter(Boolean));
    const resp = db.responsaveis.filter((r) => ids.has(r.id));
    const canal = (r) => texto(r.origem) || 'Não informado';
    const canais = [...(db.dominios?.origens ?? []), 'Não informado'];
    const porCanal = canais.map((rotulo) => ({ rotulo, valor: resp.filter((r) => canal(r) === rotulo).length }))
      .concat(contar(resp.filter((r) => !canais.includes(canal(r))), canal)).filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor);
    const municipios = contar(resp, (r) => `${r.municipio}/${r.uf}`).map(({ rotulo, valor }) => ({
      municipio: rotulo, total: valor,
      canais: Object.fromEntries(porCanal.map((c) => [c.rotulo, resp.filter((r) => `${r.municipio}/${r.uf}` === rotulo && canal(r) === c.rotulo).length])),
    }));
    res.json({
      filtro: f.filtro,
      responsaveis: resp.length,
      porCanal: porCanal.map((x) => ({ ...x, percentual: pct(x.valor, resp.length) })),
      outros: contar(resp.filter((r) => r.origem === 'Outro'), (r) => texto(r.origemOutro)).slice(0, 10),
      porMunicipio: municipios,
    });
  });

  // ---------- RF-38: gestão docente (supervisionados, validados, pendentes, tempo até validar) ----------
  server.get('/relatorios/docente', (req, res) => {
    if (!permitido(req, 'docente')) return recusar(res, 403, 'Relatório disponível para coordenação e administrador.');
    const f = filtrar(req);
    if (f.erro) return recusar(res, 403, f.erro);
    const agora = new Date().toISOString();
    const grupos = new Map();
    for (const a of f.lista) {
      for (const p of a.equipe?.professores ?? []) {
        const chave = p.id ? `id:${p.id}` : `nome:${norm(p.nome)}`;
        if (!grupos.has(chave)) grupos.set(chave, { professorId: p.id ?? null, professor: p.nome, crmv: p.crmv ?? null, atendimentos: [] });
        grupos.get(chave).atendimentos.push(a);
      }
    }
    const linhas = [...grupos.values()].map((g) => {
      const at = g.atendimentos;
      const validados = at.filter((a) => a.status === 'Validado');
      const tempos = validados.filter((a) => a.enviadoRevisaoEm && a.validadoEm).map((a) => horasEntre(a.enviadoRevisaoEm, a.validadoEm)).filter((h) => h >= 0);
      const pendentes = at.filter((a) => a.status === 'Em revisão');
      const esperas = pendentes.filter((a) => a.enviadoRevisaoEm).map((a) => horasEntre(a.enviadoRevisaoEm, agora));
      return {
        professorId: g.professorId, professor: g.professor, crmv: g.crmv,
        supervisionados: at.length, validados: validados.length, pendentes: pendentes.length,
        devolvidos: at.filter((a) => a.status === 'Devolvido').length, emAndamento: at.filter((a) => a.status === 'Em andamento').length,
        // tempo médio entre o envio à revisão e a validação (RF-38); null quando não há medição
        tempoMedioHoras: tempos.length ? Math.round((tempos.reduce((s, h) => s + h, 0) / tempos.length) * 10) / 10 : null,
        validacoesMedidas: tempos.length,
        pendenteMaisAntigoHoras: esperas.length ? Math.round(Math.max(...esperas) * 10) / 10 : null,
      };
    }).sort((a, b) => b.pendentes - a.pendentes || b.supervisionados - a.supervisionados || a.professor.localeCompare(b.professor));
    res.json({ filtro: f.filtro, professores: linhas });
  });

  // ---------- RF-37: produção acadêmica por aluno ----------
  /** Alunos que o usuário pode consultar (o aluno, só ele mesmo). */
  server.get('/relatorios/alunos', (req, res) => {
    if (!permitido(req, 'aluno')) return recusar(res, 403, 'Relatório indisponível para o seu perfil.');
    const permitidas = clinicasDoUsuario(req);
    const lista = req.perfilAtivo === 'aluno'
      ? usuarios.filter((u) => u.id === req.usuario.id)
      : usuarios.filter((u) => u.perfis.some((p) => p.perfil === 'aluno' && permitidas.includes(p.clinicaId)));
    res.json(lista.map((u) => ({ id: u.id, nome: u.nome, ativo: u.ativo !== false })).sort((a, b) => a.nome.localeCompare(b.nome)));
  });

  server.get('/relatorios/aluno', (req, res) => {
    if (!permitido(req, 'aluno')) return recusar(res, 403, 'Relatório indisponível para o seu perfil.');
    // o aluno vê só os próprios atendimentos, qualquer que seja o parâmetro enviado
    const alunoId = req.perfilAtivo === 'aluno' ? req.usuario.id : Number(req.query.alunoId);
    const aluno = usuarios.find((u) => u.id === alunoId && u.perfis.some((p) => p.perfil === 'aluno'));
    if (!aluno) return recusar(res, 404, 'Aluno não encontrado.');
    const f = filtrar(req);
    if (f.erro) return recusar(res, 403, f.erro);
    const { lista, animais, db } = f;
    // atendimentos antigos guardam só o nome do aluno
    const participou = (a) => (a.equipe?.alunos ?? []).some((x) => (x.id ? x.id === aluno.id : norm(x.nome) === norm(aluno.nome)));
    const meus = lista.filter(participou).sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
    const turma = (db.turmas ?? []).find((t) => t.id === aluno.vinculoAluno?.turmaId);
    const clinicas = new Map(db.clinicas.map((c) => [c.id, c.nome]));
    res.json({
      filtro: f.filtro,
      aluno: { id: aluno.id, nome: aluno.nome, turma: turma ? `${turma.codigo} · ${turma.periodoLetivo}` : null, semestre: aluno.vinculoAluno?.semestreCurso ?? null },
      total: meus.length,
      validados: meus.filter((a) => a.status === 'Validado').length,
      pacientes: new Set(meus.map((a) => a.animalId)).size,
      porEspecie: contar(meus, (a) => especieDe(animais.get(a.animalId))),
      porDiagnostico: contar(meus, diagnosticoDe).slice(0, 15),
      porTipo: contar(meus, (a) => a.tipo),
      atendimentos: meus.map((a) => {
        const animal = animais.get(a.animalId);
        return {
          id: a.id, numero: a.numero, data: a.data, clinica: clinicas.get(a.clinicaId) ?? a.clinicaId, tipo: a.tipo, status: a.status,
          paciente: animal?.nome ?? '—', especie: especieDe(animal), diagnostico: diagnosticoDe(a) || '—',
          professores: (a.equipe?.professores ?? []).map((p) => p.nome).join(', '),
        };
      }),
    });
  });
}

module.exports = { registrar };
