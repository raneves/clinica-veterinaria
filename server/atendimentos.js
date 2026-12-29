// Atendimento clínico (RF-04 a RF-28): abertura com número único, equipe, peso, revisão e validação, adendos,
// prescrição com assinatura, receituários, retornos, notificações e resultados de exames anexados (RF-50).
// Em produção, estas regras ficam na API real.
const { arquivoValido } = require('./arquivos');
const pad = (n, t) => String(n).padStart(t, '0');
const agora = () => new Date().toISOString();
const { hojeIso } = require('./datas');
const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
const { semAcentoTrim } = require('./texto');
const texto = (v) => String(v ?? '').trim();
const preenchido = (v) => texto(v) !== '';

const NAO_AVALIADO = 'Não foi possível avaliar';
const PERFIS_CLINICOS = ['aluno', 'professor', 'rt'];
const PERFIS_COM_CRMV = ['professor', 'rt'];
const SECOES = {
  abertura: 'Abertura', peso: 'Peso', anamnese: 'Anamnese', exame: 'Exame físico', raciocinio: 'Raciocínio clínico',
  procedimentos: 'Procedimentos', prescricao: 'Prescrição', retorno: 'Retorno', anexos: 'Exames e resultados', geral: 'Geral',
};

const temPerfil = (u, perfis) => !!u && u.perfis.some((p) => perfis.includes(p.perfil));
const crmvAtivo = (u) => !!u && u.ativo !== false && u.crmv?.situacao === 'ATIVO';
const crmvTexto = (u) => (u?.crmv ? `CRMV-${u.crmv.uf} ${u.crmv.numero}` : '');
/** Professor ou RT com CRMV ativo: valida, devolve, assina a prescrição e emite receitas. */
const ehVeterinario = (u) => temPerfil(u, PERFIS_COM_CRMV) && crmvAtivo(u);
const pessoa = (u) => ({ id: u.id, nome: u.nome, crmv: crmvTexto(u) || null });

// RNF-14: rótulos usados nas mensagens que indicam o campo
const SINAIS = { fc: ['FC', 'bpm'], fr: ['FR', 'mpm'], temp: ['Temperatura', '°C'], tpc: ['TPC', 's'] };
const CAMPOS_QUEIXA = { tempoEvolucao: 'tempo de evolução', tipoEvolucao: 'tipo de evolução', tratamentoPrevio: 'tratamento prévio', respostaTratamento: 'resposta ao tratamento' };
const CAMPOS_MANEJO = { comportamento: 'comportamento', alimentacao: 'alimentação', ambiente: 'ambiente', acessoRua: 'acesso à rua' };
const CAMPOS_SAUDE = { doencasAnteriores: 'doenças anteriores', medicacaoContinua: 'medicação contínua', demaisQueixas: 'demais queixas' };

/** Cria as coleções novas e completa os atendimentos antigos (chamado antes de o json-server criar as rotas). */
function semear(db) {
  let mudou = false;
  for (const c of ['pesagens', 'receituarios', 'notificacoes']) if (!db[c]) { db[c] = []; mudou = true; }
  db.config ??= {};
  if (!db.config.atendimento) { db.config.atendimento = { retornoDiasMaximo: 30 }; mudou = true; }

  // histórico de pesos (RF-09): cada atendimento antigo com peso vira uma pesagem
  if (!db.pesagens.length) {
    db.pesagens = (db.atendimentos ?? []).filter((a) => typeof a.pesoKg === 'number').map((a, i) => ({
      id: i + 1, animalId: a.animalId, atendimentoId: a.id, data: a.data, dataHora: `${a.data}T08:00:00.000Z`,
      pesoKg: a.pesoKg, escoreCorporal: a.escoreCorporal ?? null, registradoPor: { id: null, nome: a.aluno || 'Importado' },
    }));
    mudou = mudou || db.pesagens.length > 0;
  }
  // RF-28: o próximo retorno já cadastrado no paciente vira a data prevista do último atendimento dele
  const migrar = (db.atendimentos ?? []).filter((a) => !a.clinicaId);
  for (const animal of db.animais ?? []) {
    const ultimo = migrar.filter((a) => a.animalId === animal.id).sort((x, y) => y.data.localeCompare(x.data) || y.id - x.id)[0];
    if (ultimo && animal.proximoRetorno && !ultimo.retornoPrevisto && animal.proximoRetorno >= ultimo.data) ultimo.retornoPrevisto = animal.proximoRetorno;
  }
  for (const a of db.atendimentos ?? []) {
    if (a.clinicaId) continue;
    Object.assign(a, {
      clinicaId: 'lda', dataHora: `${a.data}T08:00:00.000Z`, queixaPrincipal: a.queixaPrincipal ?? a.diagnostico ?? '',
      equipe: a.equipe ?? { alunos: a.aluno ? [{ id: null, nome: a.aluno }] : [], professores: a.professor ? [{ id: null, nome: a.professor, crmv: null }] : [] },
      comentarios: [], adendos: [], historico: [],
    });
    mudou = true;
  }
  return mudou;
}

function registrar(server, router, { usuarios }) {
  const estado = () => router.db.getState();
  const recusar = (res, status, message, extra) => res.status(status).json({ message, ...(extra ?? {}) });
  const proximoId = (lista) => Math.max(0, ...lista.map((x) => Number(x.id)).filter(Number.isFinite)) + 1;
  const config = () => ({ retornoDiasMaximo: 30, ...estado().config?.atendimento });
  /** RF-23: prazo de retorno da clínica; sem valor próprio, vale o padrão geral. */
  const prazoRetorno = (clinicaId) => Number(estado().clinicas?.find((c) => c.id === clinicaId)?.retornoDiasMaximo) || config().retornoDiasMaximo;
  const atendimentoDb = (id) => router.db.get('atendimentos').find({ id: Number(id) });
  const usuario = (id) => usuarios.find((u) => u.id === Number(id));

  function notificar(destinatarios, textoMsg, link) {
    const lista = router.db.get('notificacoes');
    for (const u of destinatarios) {
      if (!u?.id) continue;
      lista.push({ id: proximoId(estado().notificacoes), usuarioId: u.id, texto: textoMsg, link, criadaEm: agora(), lida: false }).write();
    }
  }

  function registrarHistorico(a, acao, req, detalhe) {
    return [...(a.historico ?? []), { acao, dataHora: agora(), usuario: pessoa(req.usuario), detalhe: detalhe ?? null }];
  }

  /** Equipe (RF-06): ids → nomes; professor obrigatório e com CRMV ativo. */
  function montarEquipe(equipe) {
    const alunos = [], professores = [];
    for (const x of equipe?.alunos ?? []) {
      const u = usuario(x.id ?? x);
      if (!u || u.ativo === false || !temPerfil(u, ['aluno'])) return { erro: 'Aluno inválido ou inativo.' };
      alunos.push({ id: u.id, nome: u.nome });
    }
    for (const x of equipe?.professores ?? []) {
      const u = usuario(x.id ?? x);
      if (!u || !temPerfil(u, PERFIS_COM_CRMV.concat('coord')) || !crmvAtivo(u)) return { erro: `${u?.nome ?? 'Professor'} precisa ser professor ou médico-veterinário com CRMV ativo.` };
      professores.push(pessoa(u));
    }
    if (!professores.length) return { erro: 'Informe ao menos um professor responsável (com CRMV).' };
    return { equipe: { alunos, professores } };
  }

  /** RNF-14: sinais vitais fora do que é possível medir (erro de digitação). Faixa normal da espécie só destaca, não bloqueia (RF-10). */
  function sinaisImpossiveis(sinais) {
    const limites = estado().dominios?.limitesPlausiveis ?? {};
    const br = (n) => String(n).replace('.', ',');
    return Object.entries(SINAIS).flatMap(([campo, [rotulo, unidade]]) => {
      const v = sinais?.[campo], l = limites[campo];
      if (v === null || v === undefined || v === '' || !l) return [];
      return typeof v === 'number' && v >= l.min && v <= l.max ? [] : [{ campo, texto: `${rotulo}: ${br(v)} ${unidade} não é um valor possível (use de ${br(l.min)} a ${br(l.max)}).` }];
    });
  }

  /** O que falta para enviar à revisão ou validar. */
  function pendencias(a, db, paraValidar) {
    const p = [];
    const dom = db.dominios;
    if (!db.pesagens.some((x) => x.atendimentoId === a.id)) p.push({ secao: 'peso', texto: 'Registrar o peso do atendimento.' });
    const an = a.anamnese ?? {};
    if (!preenchido(a.queixaPrincipal)) p.push({ secao: 'anamnese', texto: 'Queixa principal.' });
    const nomes = (campos, faltam) => faltam.map((c) => campos[c]).join(', ');
    const faltaA = Object.keys(CAMPOS_QUEIXA).filter((c) => !preenchido(an.queixa?.[c]));
    if (faltaA.length) p.push({ secao: 'anamnese', texto: `Anamnese A, evolução da queixa: ${nomes(CAMPOS_QUEIXA, faltaA)}.` });
    const m = an.manejo ?? {};
    const faltaB = Object.keys(CAMPOS_MANEJO).filter((c) => !preenchido(m[c])).map((c) => CAMPOS_MANEJO[c]);
    const vacOk = ['Não vacinado', 'Não sabe informar'].includes(m.vacinacao?.situacao) || (m.vacinacao?.itens ?? []).some((v) => preenchido(v.produto) && preenchido(v.data));
    const vermOk = ['Não vermifugado', 'Não sabe informar'].includes(m.vermifugacao?.situacao) || (m.vermifugacao?.itens ?? []).some((v) => preenchido(v.produto) && preenchido(v.data));
    if (!vacOk) faltaB.push('vacinação (produto e data)');
    if (!vermOk) faltaB.push('vermifugação (produto e data)');
    if (faltaB.length) p.push({ secao: 'anamnese', texto: `Anamnese B, manejo geral: ${faltaB.join(', ')}.` });
    const s = an.saude ?? {};
    const faltaC = Object.keys(CAMPOS_SAUDE).filter((c) => !preenchido(s[c]));
    if (faltaC.length) p.push({ secao: 'anamnese', texto: `Anamnese C: ${nomes(CAMPOS_SAUDE, faltaC)}.` });
    const sist = an.sistemas ?? {};
    const faltaD = (dom.sistemasAnamnese ?? []).filter((n) => !sist[n]?.situacao || (sist[n].situacao === 'Sim' && !preenchido(sist[n].descricao)));
    if (faltaD.length) p.push({ secao: 'anamnese', texto: `Anamnese D, sistemas sem resposta: ${faltaD.map((n) => n.toLowerCase()).join(', ')}.` });

    // "não foi possível avaliar" conta como preenchido quando traz o motivo (e o texto, se o motivo for "Outro") — RNF-14
    const motivoOk = (x) => preenchido(x?.motivo) && (x.motivo !== 'Outro' || preenchido(x.justificativa));
    const sv = a.sinaisVitais ?? {};
    const faltaSv = ['fc', 'fr', 'temp', 'tpc'].filter((c) => typeof sv[c] !== 'number' && !motivoOk(sv.naoAvaliado?.[c]));
    if (faltaSv.length) p.push({ secao: 'exame', texto: `Sinais vitais: ${faltaSv.map((c) => SINAIS[c][0]).join(', ')}. Informe o valor ou "não foi possível avaliar" com o motivo.` });
    for (const x of sinaisImpossiveis(sv)) p.push({ secao: 'exame', texto: x.texto });
    const ef = a.exameFisico ?? {};
    const faltaPar = (dom.parametrosClinicos ?? []).filter((x) => !(preenchido(ef.parametros?.[x.campo]) && (ef.parametros[x.campo] !== NAO_AVALIADO || motivoOk(ef.naoAvaliado?.[x.campo]))));
    if (faltaPar.length) p.push({ secao: 'exame', texto: `Parâmetros: ${faltaPar.map((x) => x.rotulo.toLowerCase()).join(', ')}.` });
    const faltaSis = (dom.sistemasExame ?? []).filter((n) => {
      const x = ef.sistemas?.[n];
      if (!x?.situacao) return true;
      if (x.situacao === 'Alterado') return !preenchido(x.descricao);
      if (x.situacao === 'Não avaliado') return !motivoOk({ motivo: x.motivo, justificativa: x.descricao });
      return false;
    });
    if (faltaSis.length) p.push({ secao: 'exame', texto: `Avaliação por sistemas, sem avaliação: ${faltaSis.map((n) => n.toLowerCase()).join(', ')}.` });
    // RF-12: com autorização de pesquisa, o escore corporal (ECC) é obrigatório
    const animalA = db.animais.find((x) => x.id === a.animalId);
    if (animalA?.consentimento?.tcle && animalA.consentimento.pesquisa && !(db.pesagens.some((x) => x.atendimentoId === a.id && x.escoreCorporal))) {
      p.push({ secao: 'peso', texto: 'Escore corporal (ECC): obrigatório porque o caso tem autorização de pesquisa.' });
    }
    if (!(a.raciocinio?.problemas ?? []).some((x) => preenchido(x.descricao))) p.push({ secao: 'raciocinio', texto: 'Lista de problemas (ao menos um).' });

    if (a.tipo === 'Retorno') {
      const r = a.retorno ?? {};
      if (!preenchido(r.adesao)) p.push({ secao: 'retorno', texto: 'Adesão ao tratamento.' });
      else if (r.adesao !== 'Total' && !preenchido(r.motivoAdesao)) p.push({ secao: 'retorno', texto: 'Motivo da adesão parcial ou não adesão.' });
      if (r.efeitos?.houve === undefined || r.efeitos?.houve === null) p.push({ secao: 'retorno', texto: 'Informar se houve efeitos do tratamento.' });
    }
    if (paraValidar) {
      const d = a.diagnosticoPrincipal ?? {};
      if (!preenchido(d.nome) && !preenchido(d.suspeita)) p.push({ secao: 'raciocinio', texto: 'Diagnóstico principal ou suspeita clínica (obrigatório para validar).' });
      if (db.exames.some((x) => x.atendimentoId === a.id && x.validacao?.status === 'Pendente' && x.situacao !== 'Cancelado')) p.push({ secao: 'anexos', texto: 'Há pedidos de exame do aluno aguardando sua validação.' });
      if (db.prescricoes.some((x) => x.atendimentoId === a.id && x.situacao === 'Rascunho')) p.push({ secao: 'prescricao', texto: 'Há itens da prescrição em rascunho: assine ou exclua.' });
      if (a.tipo === 'Retorno' && !preenchido(a.retorno?.desfecho)) p.push({ secao: 'retorno', texto: 'Desfecho do caso.' });
    }
    return p;
  }

  // ---------- consultas ----------
  server.get('/atendimentos/config', (req, res) => res.json(config()));

  /** Alunos e professores das clínicas (RF-06). Professores = professor ou RT com CRMV ativo. */
  server.get('/equipe', (req, res) => {
    const clinicaId = texto(req.query.clinicaId);
    const naClinica = (u, perfis) => u.ativo !== false && u.perfis.some((p) => perfis.includes(p.perfil) && (!clinicaId || p.clinicaId === clinicaId));
    res.json({
      alunos: usuarios.filter((u) => naClinica(u, ['aluno'])).map((u) => ({ id: u.id, nome: u.nome })).sort((a, b) => a.nome.localeCompare(b.nome)),
      professores: usuarios.filter((u) => naClinica(u, PERFIS_COM_CRMV) && crmvAtivo(u)).map(pessoa).sort((a, b) => a.nome.localeCompare(b.nome)),
    });
  });

  /** Atendimento completo pelo número (RF-04), com pesagens, prescrições, receitas e o atendimento de origem. */
  // ---------- Quadro de atendimentos (cards por situação) ----------
  // Colunas: Em avaliação = enviado à revisão do professor; Validado = validado e com retorno previsto ainda não feito;
  // Concluído = validado sem nada pendente (sem retorno previsto ou com o retorno já realizado).
  const COLUNAS_QUADRO = [
    { id: 'avaliacao', nome: 'Em avaliação', descricao: 'Enviados à revisão do professor' },
    { id: 'andamento', nome: 'Em andamento', descricao: 'Em registro pelo aluno' },
    { id: 'validado', nome: 'Validado', descricao: 'Validados, com retorno previsto' },
    { id: 'devolvido', nome: 'Devolvido', descricao: 'Devolvidos ao aluno para correção' },
    { id: 'concluido', nome: 'Concluído', descricao: 'Validados e sem pendências' },
  ];
  const normQ = semAcentoTrim;
  function idade(nascimento) {
    if (!nascimento) return '';
    const n = new Date(`${nascimento}T00:00:00Z`), h = new Date();
    let meses = (h.getUTCFullYear() - n.getUTCFullYear()) * 12 + (h.getUTCMonth() - n.getUTCMonth()) - (h.getUTCDate() < n.getUTCDate() ? 1 : 0);
    if (meses < 0) return '';
    if (meses < 1) return 'menos de 1 mês';
    if (meses < 12) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
    const anos = Math.floor(meses / 12);
    return `${anos} ${anos === 1 ? 'ano' : 'anos'}`;
  }
  function colunaDe(a, db) {
    if (a.status === 'Em revisão') return 'avaliacao';
    if (a.status === 'Devolvido') return 'devolvido';
    if (a.status === 'Validado') {
      const pendente = a.retornoPrevisto && !db.atendimentos.some((x) => x.atendimentoOrigemId === a.id);
      return pendente ? 'validado' : 'concluido';
    }
    return 'andamento';
  }

  server.get('/atendimentos/quadro', (req, res) => {
    const db = estado();
    const q = normQ(req.query.q);
    const so = texto(req.query.situacao);
    const aluno = normQ(req.query.aluno);
    // limite de cards por coluna ("ver mais" aumenta só a coluna pedida): limites=avaliacao:40,validado:20
    const limites = Object.fromEntries(texto(req.query.limites).split(',').map((x) => x.split(':')).filter(([k, v]) => k && Number(v) > 0).map(([k, v]) => [k, Math.min(500, Number(v))]));
    const padrao = Math.min(500, Number(req.query.limite) || 20);
    const animais = new Map(db.animais.map((x) => [x.id, x]));
    const responsaveis = new Map(db.responsaveis.map((x) => [x.id, x]));
    const ultimoPeso = new Map();
    for (const p of [...db.pesagens].sort((x, y) => String(x.dataHora ?? x.data).localeCompare(String(y.dataHora ?? y.data)))) ultimoPeso.set(p.animalId, p.pesoKg);

    const nomesAlunos = (a) => (a.equipe?.alunos ?? []).map((x) => x.nome).filter(Boolean);
    const nomesProf = (a) => (a.equipe?.professores ?? []).map((x) => x.nome).filter(Boolean);
    const diagnostico = (a) => texto(a.diagnosticoPrincipal?.nome) || texto(a.diagnosticoPrincipal?.suspeita) || texto(a.diagnostico);

    const lista = db.atendimentos.filter((a) => a.clinicaId === req.clinicaId).filter((a) => {
      if (aluno && !nomesAlunos(a).some((n) => normQ(n) === aluno) && normQ(a.aluno) !== aluno) return false;
      if (!q) return true;
      const animal = animais.get(a.animalId);
      const resp = animal && responsaveis.get(animal.responsavelId);
      return [a.numero, animal?.nome, resp?.nome, diagnostico(a), a.queixaPrincipal, a.aluno, a.professor, ...nomesAlunos(a), ...nomesProf(a)]
        .some((v) => normQ(v).includes(q));
    }).sort((x, y) => y.data.localeCompare(x.data) || y.id - x.id);

    const cartao = (a) => {
      const animal = animais.get(a.animalId);
      const resp = animal && responsaveis.get(animal.responsavelId);
      const pets = resp ? db.animais.filter((x) => x.responsavelId === resp.id) : [];
      const desde = pets.map((x) => x.cadastro).filter(Boolean).sort()[0] ?? null;
      return {
        id: a.id, numero: a.numero, data: a.data, tipo: a.tipo, status: a.status, coluna: colunaDe(a, db),
        queixa: texto(a.queixaPrincipal), diagnostico: diagnostico(a), alunos: nomesAlunos(a).join(', ') || texto(a.aluno), professores: nomesProf(a).join(', ') || texto(a.professor),
        animal: animal ? {
          id: animal.id, nome: animal.nome, especie: animal.especieDescricao || animal.especie, raca: animal.raca || 'SRD', sexo: animal.sexo === 'M' ? 'Macho' : animal.sexo === 'F' ? 'Fêmea' : animal.sexo || '',
          idade: idade(animal.nascimento), pesoKg: ultimoPeso.get(animal.id) ?? null, prontuario: animal.prontuario ?? '', fotoId: animal.fotoId ?? null,
        } : null,
        responsavel: resp ? {
          id: resp.id, nome: resp.nome, telefone: resp.telefone, municipio: resp.municipio, uf: resp.uf, fotoId: resp.fotoId ?? null,
          pacientes: pets.length, desde,
        } : null,
      };
    };

    // totais de todas as situações (mesmo com `situacao` filtrada): são os números das abas do quadro
    const porColuna = Object.fromEntries(COLUNAS_QUADRO.map((c) => [c.id, []]));
    for (const a of lista) porColuna[colunaDe(a, db)]?.push(a);
    const totais = Object.fromEntries(COLUNAS_QUADRO.map((c) => [c.id, porColuna[c.id].length]));
    const colunas = COLUNAS_QUADRO.filter((c) => !so || c.id === so).map((c) => {
      const daColuna = porColuna[c.id];
      return { ...c, total: daColuna.length, cards: daColuna.slice(0, limites[c.id] ?? padrao).map(cartao) };
    });
    res.json({ total: colunas.reduce((s, c) => s + c.total, 0), totalGeral: lista.length, totais, colunas });
  });

  server.get(/^\/atendimentos\/numero\/([A-Za-z0-9-]+)$/, (req, res) => {
    const db = estado();
    const a = db.atendimentos.find((x) => x.numero === req.params[0]);
    if (!a) return recusar(res, 404, 'Atendimento não encontrado.');
    const animal = db.animais.find((x) => x.id === a.animalId);
    const origem = a.atendimentoOrigemId ? db.atendimentos.find((x) => x.id === a.atendimentoOrigemId) : null;
    const pesosOrigem = origem ? db.pesagens.filter((x) => x.atendimentoId === origem.id) : [];
    res.json({
      atendimento: a,
      animal,
      responsavel: animal ? db.responsaveis.find((r) => r.id === animal.responsavelId) : null,
      clinica: (() => { const c = db.clinicas.find((x) => x.id === a.clinicaId); return c ? { ...c, retornoDiasMaximo: prazoRetorno(c.id) } : null; })(),
      pesagens: db.pesagens.filter((x) => x.atendimentoId === a.id).sort((x, y) => x.dataHora.localeCompare(y.dataHora)),
      prescricoes: db.prescricoes.filter((x) => x.atendimentoId === a.id),
      receituarios: db.receituarios.filter((x) => x.atendimentoId === a.id).map(({ id, tipo, emitidoEm, prescritor, vias }) => ({ id, tipo, emitidoEm, prescritor, vias })),
      origem: origem ? {
        atendimento: { id: origem.id, numero: origem.numero, data: origem.data, tipo: origem.tipo, diagnostico: origem.diagnostico, retornoPrevisto: origem.retornoPrevisto ?? null },
        ultimoPeso: pesosOrigem.sort((x, y) => y.dataHora.localeCompare(x.dataHora))[0] ?? null,
        prescricoes: db.prescricoes.filter((x) => x.atendimentoId === origem.id || (!x.atendimentoId && x.animalId === origem.animalId && x.data === origem.data)),
      } : null,
      retornos: db.atendimentos.filter((x) => x.atendimentoOrigemId === a.id).map(({ id, numero, data, status }) => ({ id, numero, data, status })),
      exames: db.exames.filter((x) => x.atendimentoId === a.id).sort((x, y) => y.data.localeCompare(x.data) || y.id - x.id),
      secoes: SECOES,
    });
  });

  /** Atendimentos anteriores do animal para escolher a origem do retorno (RF-23), com o prazo do RF-05. */
  server.get(/^\/animais\/(\d+)\/atendimentos-anteriores$/, (req, res) => {
    const db = estado();
    const animalId = Number(req.params[0]);
    const hoje = hojeIso();
    const retornoDiasMaximo = prazoRetorno(req.clinicaId);
    res.json(db.atendimentos.filter((a) => a.animalId === animalId && a.tipo !== 'Retorno')
      .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id)
      .map((a) => {
        const dias = diasEntre(a.data, hoje);
        const peso = db.pesagens.filter((x) => x.atendimentoId === a.id).sort((x, y) => y.dataHora.localeCompare(x.dataHora))[0];
        return { id: a.id, numero: a.numero, data: a.data, tipo: a.tipo, diagnostico: a.diagnostico, status: a.status, dias, elegivel: dias <= retornoDiasMaximo, ultimoPesoKg: peso?.pesoKg ?? a.pesoKg ?? null };
      }));
  });

  /**
   * RF-04 e RF-23: o que a recepção vê ao abrir o atendimento, para decidir entre retorno e nova consulta: últimos atendimentos,
   * dias desde o primeiro (informativo) e a sugestão, pelo prazo de retorno da clínica contado da consulta de origem.
   */
  server.get(/^\/animais\/(\d+)\/resumo-abertura$/, (req, res) => {
    const animalId = Number(req.params[0]);
    const hoje = hojeIso();
    const retornoDiasMaximo = prazoRetorno(req.clinicaId);
    const lista = estado().atendimentos.filter((a) => a.animalId === animalId).sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
    const primeiro = lista.at(-1);
    const temOrigem = lista.some((a) => a.tipo !== 'Retorno' && diasEntre(a.data, hoje) <= retornoDiasMaximo);
    res.json({
      total: lista.length, retornoDiasMaximo, sugestao: !lista.length ? 'Primeira consulta' : temOrigem ? 'Retorno' : 'Nova consulta',
      primeiro: primeiro ? { data: primeiro.data, dias: Math.max(0, diasEntre(primeiro.data, hoje)) } : null,
      ultimos: lista.slice(0, 3).map((a) => ({ id: a.id, numero: a.numero, data: a.data, tipo: a.tipo, diagnostico: a.diagnostico, status: a.status, dias: Math.max(0, diasEntre(a.data, hoje)) })),
    });
  });

  /** RF-28: retornos previstos e os não realizados, com o telefone do responsável. */
  server.get('/retornos-previstos', (req, res) => {
    const db = estado();
    const hoje = hojeIso();
    const de = texto(req.query.de), ate = texto(req.query.ate), situacao = texto(req.query.situacao), clinica = texto(req.query.clinicaId);
    const lista = db.atendimentos.filter((a) => a.retornoPrevisto && (!clinica || a.clinicaId === clinica) && (!de || a.retornoPrevisto >= de) && (!ate || a.retornoPrevisto <= ate)).map((a) => {
      const animal = db.animais.find((x) => x.id === a.animalId);
      const resp = animal && db.responsaveis.find((r) => r.id === animal.responsavelId);
      const realizado = db.atendimentos.find((x) => x.atendimentoOrigemId === a.id);
      const sit = realizado ? 'Realizado' : a.retornoPrevisto < hoje ? 'Não realizado' : a.retornoPrevisto === hoje ? 'Hoje' : 'Previsto';
      return {
        atendimentoId: a.id, numero: a.numero, dataAtendimento: a.data, retornoPrevisto: a.retornoPrevisto, situacao: sit,
        diasAtraso: sit === 'Não realizado' ? diasEntre(a.retornoPrevisto, hoje) : 0, diagnostico: a.diagnostico,
        retornoNumero: realizado?.numero ?? null, animalId: a.animalId, animal: animal?.nome ?? '—', especie: animal?.especie ?? '',
        responsavel: resp?.nome ?? '—', telefone: resp?.telefone ?? '', telefone2: resp?.telefone2 ?? '', clinicaId: a.clinicaId,
      };
    }).filter((x) => !situacao || x.situacao === situacao)
      .sort((a, b) => Number(b.situacao === 'Não realizado') - Number(a.situacao === 'Não realizado') || a.retornoPrevisto.localeCompare(b.retornoPrevisto));
    res.json(lista);
  });

  server.get('/notificacoes/minhas', (req, res) => {
    res.json(estado().notificacoes.filter((n) => n.usuarioId === req.usuario.id).sort((a, b) => Number(a.lida) - Number(b.lida) || b.criadaEm.localeCompare(a.criadaEm)).slice(0, 30));
  });
  server.post(/^\/notificacoes\/(\d+)\/lida$/, (req, res) => {
    const n = router.db.get('notificacoes').find({ id: Number(req.params[0]), usuarioId: req.usuario.id });
    if (!n.value()) return recusar(res, 404, 'Notificação não encontrada.');
    res.json(n.assign({ lida: true }).write());
  });
  server.post('/notificacoes/todas-lidas', (req, res) => {
    router.db.get('notificacoes').filter({ usuarioId: req.usuario.id }).each((n) => { n.lida = true; }).value();
    router.db.write();
    res.json({ ok: true });
  });

  // ---------- RF-04 a RF-07: abertura e alteração do atendimento ----------
  server.post('/atendimentos', (req, res, next) => {
    const db = estado();
    const c = req.body ?? {};
    const animal = db.animais.find((a) => a.id === Number(c.animalId));
    if (!animal) return recusar(res, 422, 'Paciente não encontrado.', { campos: ['animalId'] });
    const clinica = db.clinicas.find((x) => x.id === c.clinicaId && x.ativo !== false);
    if (!clinica) return recusar(res, 422, 'Clínica não encontrada ou inativa.', { campos: ['clinicaId'] });
    if (!req.usuario.perfis.some((p) => p.clinicaId === clinica.id)) return recusar(res, 403, 'Você não atua nesta clínica.');
    if (!db.dominios.tiposAtendimento.includes(c.tipo)) return recusar(res, 422, 'Escolha primeira consulta, retorno ou nova consulta.', { campos: ['tipo'] });
    if (!preenchido(c.queixaPrincipal)) return recusar(res, 422, 'Informe a queixa principal.', { campos: ['queixaPrincipal'] });

    const hoje = hojeIso();
    let atendimentoOrigemId = null;
    if (c.tipo === 'Retorno') {
      const origem = db.atendimentos.find((a) => a.id === Number(c.atendimentoOrigemId));
      if (!origem || origem.animalId !== animal.id) return recusar(res, 422, 'Escolha o atendimento de origem do retorno.', { campos: ['atendimentoOrigemId'] });
      const retornoDiasMaximo = prazoRetorno(clinica.id);
      const dias = diasEntre(origem.data, hoje);
      if (dias > retornoDiasMaximo) return recusar(res, 422, `O atendimento de origem foi há ${dias} dias. Retorno vale até ${retornoDiasMaximo} dias; abra como nova consulta.`, { campos: ['tipo'] });
      atendimentoOrigemId = origem.id;
    }
    const eq = montarEquipe(c.equipe);
    if (eq.erro) return recusar(res, 422, eq.erro, { campos: ['equipe'] });

    // RF-07: origem do responsável, perguntada só se ainda não foi registrada
    const resp = db.responsaveis.find((r) => r.id === animal.responsavelId);
    if (resp && !preenchido(resp.origem) && preenchido(c.origemResponsavel)) {
      if (c.origemResponsavel === 'Outro' && !preenchido(c.origemOutro)) return recusar(res, 422, 'Descreva como o responsável conheceu a clínica.', { campos: ['origemOutro'] });
      router.db.get('responsaveis').find({ id: resp.id }).assign({ origem: c.origemResponsavel, origemOutro: c.origemResponsavel === 'Outro' ? texto(c.origemOutro) : '' }).write();
    }

    const ano = hoje.slice(0, 4);
    const prefixo = `${clinica.sigla ?? clinica.id.toUpperCase()}-${ano}-`;
    const seq = Math.max(0, ...db.atendimentos.filter((a) => a.numero?.startsWith(prefixo)).map((a) => Number(a.numero.split('-').pop()))) + 1;
    req.body = {
      animalId: animal.id, clinicaId: clinica.id, numero: `${prefixo}${pad(seq, 6)}`, data: hoje, dataHora: agora(),
      tipo: c.tipo, atendimentoOrigemId, queixaPrincipal: texto(c.queixaPrincipal), equipe: eq.equipe,
      aluno: eq.equipe.alunos.map((x) => x.nome).join(', '), professor: eq.equipe.professores.map((x) => x.nome).join(', '),
      diagnostico: texto(c.queixaPrincipal), status: 'Em andamento', pesoKg: null, escoreCorporal: null,
      anamnese: {}, exameFisico: {}, sinaisVitais: {}, raciocinio: { problemas: [] }, diagnosticoPrincipal: {}, procedimentos: [],
      retorno: c.tipo === 'Retorno' ? {} : null, retornoPrevisto: null, comentarios: [], adendos: [],
      historico: [{ acao: 'Aberto', dataHora: agora(), usuario: pessoa(req.usuario), detalhe: null }], criadoPor: pessoa(req.usuario),
    };
    next();
  });

  server.put(/^\/atendimentos\/(\d+)$/, (req, res, next) => {
    const db = estado();
    const a = db.atendimentos.find((x) => x.id === Number(req.params[0]));
    if (!a) return recusar(res, 404, 'Atendimento não encontrado.');
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento validado não pode ser alterado. Registre um adendo.');
    if (a.status === 'Em revisão' && !ehVeterinario(req.usuario)) return recusar(res, 409, 'O atendimento está em revisão pelo professor. Aguarde a devolução para alterar.');
    // a recepção (e o administrador) altera só a queixa principal e a equipe; o registro clínico é do aluno, professor ou RT
    const corpo = req.body ?? {};
    const c = temPerfil(req.usuario, PERFIS_CLINICOS) ? corpo : Object.fromEntries(['queixaPrincipal', 'equipe'].filter((k) => corpo[k] !== undefined).map((k) => [k, corpo[k]]));
    // só os sinais alterados agora: valor antigo já gravado não impede salvar as outras seções (aparece nas pendências)
    const impossiveis = sinaisImpossiveis(c.sinaisVitais).filter((x) => c.sinaisVitais[x.campo] !== a.sinaisVitais?.[x.campo]);
    if (impossiveis.length) return recusar(res, 422, impossiveis.map((x) => x.texto).join(' '), { campos: impossiveis.map((x) => x.campo) });
    let equipe = a.equipe;
    if (c.equipe && JSON.stringify(c.equipe) !== JSON.stringify(a.equipe)) {
      const eq = montarEquipe(c.equipe);
      if (eq.erro) return recusar(res, 422, eq.erro, { campos: ['equipe'] });
      equipe = eq.equipe;
    }
    const diag = c.diagnosticoPrincipal ?? a.diagnosticoPrincipal ?? {};
    // campos que só a API muda: número, data e hora (RF-04), clínica, situação, comentários, adendos e histórico
    const fixos = ['id', 'numero', 'data', 'dataHora', 'clinicaId', 'animalId', 'tipo', 'atendimentoOrigemId', 'status', 'comentarios', 'adendos', 'historico', 'criadoPor', 'validadoPor', 'validadoEm', 'pesoKg', 'escoreCorporal', 'retornoPrevisto', 'retornoProgramado', 'tcle', 'relatoCaso'];
    req.body = {
      ...a, ...c, ...Object.fromEntries(fixos.map((k) => [k, a[k]])), equipe,
      aluno: equipe.alunos.map((x) => x.nome).join(', '), professor: equipe.professores.map((x) => x.nome).join(', '),
      diagnostico: texto(diag.nome) || texto(diag.suspeita) || texto(c.queixaPrincipal ?? a.queixaPrincipal),
      atualizadoEm: agora(),
    };
    next();
  });

  server.patch(/^\/atendimentos\/\d+$/, (req, res) => recusar(res, 405, 'Use PUT com o atendimento completo.'));

  server.delete(/^\/atendimentos\/(\d+)$/, (req, res, next) => {
    const db = estado();
    const a = db.atendimentos.find((x) => x.id === Number(req.params[0]));
    if (!a) return recusar(res, 404, 'Atendimento não encontrado.');
    if (a.status !== 'Em andamento') return recusar(res, 409, 'Só é possível excluir atendimento em andamento (não enviado à revisão).');
    if (db.pesagens.some((x) => x.atendimentoId === a.id) || db.prescricoes.some((x) => x.atendimentoId === a.id) || db.exames.some((x) => x.atendimentoId === a.id)) {
      return recusar(res, 409, 'Este atendimento já tem peso, prescrição ou exame registrados e não pode ser excluído.');
    }
    next();
  });

  // ---------- RF-21 e RF-22: revisão, devolução, validação, comentários e adendos ----------
  const acao = (nome, fn) => server.post(new RegExp(`^/atendimentos/(\\d+)/${nome}$`), (req, res) => {
    const a = estado().atendimentos.find((x) => x.id === Number(req.params[0]));
    if (!a) return recusar(res, 404, 'Atendimento não encontrado.');
    return fn(req, res, a);
  });
  const link = (a) => `/atendimentos/${a.numero}`;

  acao('enviar-revisao', (req, res, a) => {
    if (!temPerfil(req.usuario, PERFIS_CLINICOS)) return recusar(res, 403, 'Só aluno, professor ou médico-veterinário envia o atendimento à revisão.');
    if (!['Em andamento', 'Devolvido'].includes(a.status)) return recusar(res, 409, `Atendimento ${a.status.toLowerCase()} não pode ser enviado à revisão.`);
    const p = pendencias(a, estado(), false);
    if (p.length) return recusar(res, 422, 'Complete o atendimento antes de enviar à revisão.', { pendencias: p });
    const atualizado = atendimentoDb(a.id).assign({ status: 'Em revisão', enviadoRevisaoEm: agora(), historico: registrarHistorico(a, 'Enviado à revisão', req) }).write();
    notificar(a.equipe.professores.map((x) => usuario(x.id)), `Atendimento ${a.numero} aguardando sua revisão.`, link(a));
    res.json(atualizado);
  });

  acao('devolver', (req, res, a) => {
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV devolve o atendimento.');
    if (a.status !== 'Em revisão') return recusar(res, 409, 'Só é possível devolver atendimento em revisão.');
    const comentario = texto(req.body?.comentario);
    const abertos = (a.comentarios ?? []).filter((x) => !x.resolvido);
    if (!comentario && !abertos.length) return recusar(res, 422, 'Escreva o que o aluno deve corrigir (comentário geral ou por seção).', { campos: ['comentario'] });
    const comentarios = comentario ? [...(a.comentarios ?? []), { id: proximoId(a.comentarios ?? []), secao: 'geral', texto: comentario, autor: pessoa(req.usuario), dataHora: agora(), resolvido: false }] : a.comentarios;
    const atualizado = atendimentoDb(a.id).assign({ status: 'Devolvido', comentarios, historico: registrarHistorico(a, 'Devolvido ao aluno', req, comentario || null) }).write();
    notificar(a.equipe.alunos.map((x) => usuario(x.id)), `Atendimento ${a.numero} devolvido para correção por ${req.usuario.nome}.`, link(a));
    res.json(atualizado);
  });

  acao('validar', (req, res, a) => {
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV valida o atendimento.');
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento já validado.');
    if (a.status === 'Devolvido') return recusar(res, 409, 'O atendimento foi devolvido ao aluno. Aguarde o reenvio.');
    const p = pendencias(a, estado(), true);
    if (p.length) return recusar(res, 422, 'Ainda há pendências para validar.', { pendencias: p });
    const atualizado = atendimentoDb(a.id).assign({
      status: 'Validado', validadoPor: pessoa(req.usuario), validadoEm: agora(), historico: registrarHistorico(a, 'Validado', req),
    }).write();
    notificar(a.equipe.alunos.map((x) => usuario(x.id)), `Atendimento ${a.numero} validado por ${req.usuario.nome}.`, link(a));
    res.json(atualizado);
  });

  acao('pendencias', (req, res, a) => res.json(pendencias(a, estado(), true)));

  acao('comentarios', (req, res, a) => {
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV comenta a revisão.');
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento validado: use adendo.');
    const secao = texto(req.body?.secao) || 'geral';
    const t = texto(req.body?.texto);
    if (!SECOES[secao]) return recusar(res, 422, 'Seção inválida.');
    if (!t) return recusar(res, 422, 'Escreva o comentário.', { campos: ['texto'] });
    const comentarios = [...(a.comentarios ?? []), { id: proximoId(a.comentarios ?? []), secao, texto: t, autor: pessoa(req.usuario), dataHora: agora(), resolvido: false }];
    res.status(201).json(atendimentoDb(a.id).assign({ comentarios }).write());
  });

  server.post(/^\/atendimentos\/(\d+)\/comentarios\/(\d+)\/resolver$/, (req, res) => {
    const a = estado().atendimentos.find((x) => x.id === Number(req.params[0]));
    if (!a) return recusar(res, 404, 'Atendimento não encontrado.');
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento validado.');
    const id = Number(req.params[1]);
    if (!(a.comentarios ?? []).some((x) => x.id === id)) return recusar(res, 404, 'Comentário não encontrado.');
    const comentarios = a.comentarios.map((x) => (x.id === id ? { ...x, resolvido: true, resolvidoPor: pessoa(req.usuario), resolvidoEm: agora() } : x));
    res.json(atendimentoDb(a.id).assign({ comentarios }).write());
  });

  acao('adendos', (req, res, a) => {
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV registra adendo.');
    if (a.status !== 'Validado') return recusar(res, 409, 'Adendo é só para atendimento validado. Enquanto não validado, altere o próprio registro.');
    const t = texto(req.body?.texto);
    if (!t) return recusar(res, 422, 'Escreva o adendo.', { campos: ['texto'] });
    const secao = SECOES[texto(req.body?.secao)] ? texto(req.body.secao) : 'geral';
    const adendos = [...(a.adendos ?? []), { id: proximoId(a.adendos ?? []), secao, texto: t, autor: pessoa(req.usuario), dataHora: agora() }];
    res.status(201).json(atendimentoDb(a.id).assign({ adendos, historico: registrarHistorico(a, 'Adendo registrado', req) }).write());
  });

  // ---------- RF-09: peso por atendimento (histórico nunca é apagado) ----------
  server.post('/pesagens', (req, res, next) => {
    const db = estado();
    const a = db.atendimentos.find((x) => x.id === Number(req.body?.atendimentoId));
    if (!a) return recusar(res, 422, 'Atendimento não encontrado.', { campos: ['atendimentoId'] });
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento validado não recebe nova pesagem.');
    const peso = Math.round(Number(String(req.body?.pesoKg ?? '').replace(',', '.')) * 100) / 100;
    if (!(peso > 0) || peso > 2000) return recusar(res, 422, 'Informe o peso em kg (maior que zero, até 2 casas decimais).', { campos: ['pesoKg'] });
    const ecc = req.body?.escoreCorporal === null || req.body?.escoreCorporal === '' || req.body?.escoreCorporal === undefined ? null : Number(req.body.escoreCorporal);
    if (ecc !== null && (!Number.isInteger(ecc) || ecc < 1 || ecc > 9)) return recusar(res, 422, 'Escore corporal de 1 a 9.', { campos: ['escoreCorporal'] });
    req.body = { atendimentoId: a.id, animalId: a.animalId, data: hojeIso(), dataHora: agora(), pesoKg: peso, escoreCorporal: ecc, registradoPor: pessoa(req.usuario) };
    atendimentoDb(a.id).assign({ pesoKg: peso, escoreCorporal: ecc ?? a.escoreCorporal ?? null }).write();
    next();
  });
  server.all(/^\/pesagens\/\d+$/, (req, res, next) => (['PUT', 'PATCH', 'DELETE'].includes(req.method)
    ? recusar(res, 409, 'O histórico de pesos não é alterado nem apagado. Registre uma nova pesagem.') : next()));

  // ---------- RF-16 e RF-18: itens da prescrição ligados ao atendimento ----------
  const CAMPOS_PRESCRICAO = { medicamento: 'medicamento', principioAtivo: 'princípio ativo', apresentacao: 'apresentação', concentracao: 'concentração', unidadeConcentracao: 'unidade da concentração', doseValor: 'dose', doseUnidade: 'unidade da dose', via: 'via', frequencia: 'frequência', duracao: 'duração', quantidadeTotal: 'quantidade total' };
  server.use((req, res, next) => {
    const m = req.path.match(/^\/prescricoes(?:\/(\d+))?$/);
    if (!m || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    const db = estado();
    const atual = m[1] ? db.prescricoes.find((p) => p.id === Number(m[1])) : null;
    if (m[1] && !atual) return recusar(res, 404, 'Item de prescrição não encontrado.');
    const atendimentoId = Number(req.body?.atendimentoId ?? atual?.atendimentoId) || null;
    if (!atendimentoId) {
      // RF-16: toda prescrição nasce num atendimento. As antigas, sem atendimento, só o professor ou RT corrige.
      if (req.method === 'POST') return recusar(res, 422, 'A prescrição é feita dentro do atendimento. Abra o atendimento do paciente e use a aba Prescrição.', { campos: ['atendimentoId'] });
      if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV altera uma prescrição antiga.');
      return next();
    }
    const a = db.atendimentos.find((x) => x.id === atendimentoId);
    if (!a) return recusar(res, 422, 'Atendimento não encontrado.');
    if (a.clinicaId !== req.clinicaId) return recusar(res, 403, 'Este atendimento é de outra clínica.');
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento validado: a prescrição não pode mais ser alterada.');
    if (a.status === 'Em revisão' && !ehVeterinario(req.usuario)) return recusar(res, 409, 'O atendimento está em revisão pelo professor.');
    if (req.method === 'DELETE') {
      if (db.receituarios.some((r) => r.itens.some((i) => i.id === atual.id))) return recusar(res, 409, 'Este item já saiu em receita emitida. Mantenha-o e ajuste a prescrição com um novo item.');
      return next();
    }
    if (!temPerfil(req.usuario, PERFIS_CLINICOS)) return recusar(res, 403, 'Só aluno, professor ou médico-veterinário prescreve.');

    const c = { ...(atual ?? {}), ...req.body };
    for (const k of ['medicamento', 'principioAtivo', 'apresentacao', 'unidadeConcentracao', 'doseUnidade', 'via', 'frequencia', 'duracao', 'quantidadeTotal', 'observacao']) c[k] = texto(c[k]);
    c.concentracao = Number(c.concentracao); c.doseValor = Number(c.doseValor);
    const falta = Object.keys(CAMPOS_PRESCRICAO).filter((k) => (['concentracao', 'doseValor'].includes(k) ? !(c[k] > 0) : !c[k]));
    if (falta.length) return recusar(res, 422, `Preencha: ${falta.map((k) => CAMPOS_PRESCRICAO[k]).join(', ')}.`, { campos: falta });
    const med = c.medicamentoId ? db.medicamentos.find((x) => x.id === Number(c.medicamentoId)) : null;
    const controleEspecial = med ? !!med.controleEspecial : !!c.controleEspecial;
    const vet = ehVeterinario(req.usuario);
    const assinar = vet && req.body?.assinar === true;
    // aluno redige rascunho; alteração de item assinado volta para rascunho até o professor assinar de novo
    const situacao = assinar ? 'Assinada' : 'Rascunho';
    req.body = {
      ...c, id: atual?.id, animalId: a.animalId, atendimentoId: a.id, data: atual?.data ?? hojeIso(), medicamentoId: med?.id ?? null,
      controleEspecial, receita: controleEspecial ? 'Controle especial' : 'Simples',
      volume: c.volume === null || c.volume === '' || c.volume === undefined ? null : Number(c.volume), volumeEditado: !!c.volumeEditado,
      dose: `${String(c.doseValor).replace('.', ',')} ${c.doseUnidade}`, desfecho: atual?.desfecho && atual.desfecho !== 'Rascunho' ? atual.desfecho : (situacao === 'Rascunho' ? 'Rascunho' : 'Em tratamento'),
      situacao, redigidoPor: atual?.redigidoPor ?? pessoa(req.usuario), redigidoPorAluno: atual?.redigidoPorAluno ?? temPerfil(req.usuario, ['aluno']),
      assinadoPor: assinar ? pessoa(req.usuario) : null, assinadoEm: assinar ? agora() : null, cienciaRascunhoAluno: assinar && !!req.body?.ciente,
    };
    if (assinar && req.body.redigidoPorAluno && !req.body.cienciaRascunhoAluno) {
      return recusar(res, 409, 'Este item foi redigido por aluno. Confirme que está ciente do que foi prescrito.', { exigeCiencia: true });
    }
    delete req.body.assinar; delete req.body.ciente;
    if (req.method === 'POST') delete req.body.id;
    if (req.method === 'PATCH') req.method = 'PUT';
    next();
  });

  /** O professor assina todos os itens em rascunho de uma vez, dando ciência do que o aluno redigiu (observação do RF-16). */
  acao('assinar-prescricao', (req, res, a) => {
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV assina a prescrição.');
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento validado.');
    const rascunhos = estado().prescricoes.filter((p) => p.atendimentoId === a.id && p.situacao === 'Rascunho');
    if (!rascunhos.length) return recusar(res, 409, 'Não há itens em rascunho.');
    if (rascunhos.some((p) => p.redigidoPorAluno) && req.body?.ciente !== true) {
      return recusar(res, 409, 'Há itens redigidos por aluno. Confirme que está ciente do que foi prescrito.', { exigeCiencia: true });
    }
    const quando = agora();
    for (const p of rascunhos) {
      router.db.get('prescricoes').find({ id: p.id }).assign({
        situacao: 'Assinada', assinadoPor: pessoa(req.usuario), assinadoEm: quando, cienciaRascunhoAluno: !!p.redigidoPorAluno,
        desfecho: p.desfecho === 'Rascunho' ? 'Em tratamento' : p.desfecho,
      }).write();
    }
    res.json({ assinados: rascunhos.length });
  });

  // ---------- RF-19 e RF-20: receituários (registro imutável com os dados do prescritor, local, data e hora) ----------
  acao('receituarios', (req, res, a) => {
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só usuário com CRMV ativo emite receituário.');
    const db = estado();
    const itens = db.prescricoes.filter((p) => p.atendimentoId === a.id && (!req.body?.itens || req.body.itens.includes(p.id)));
    if (!itens.length) return recusar(res, 422, 'Não há itens de prescrição para emitir.');
    if (itens.some((p) => p.situacao !== 'Assinada')) return recusar(res, 409, 'Assine a prescrição antes de emitir o receituário.');
    const animal = db.animais.find((x) => x.id === a.animalId);
    const resp = db.responsaveis.find((r) => r.id === animal.responsavelId);
    const clinica = db.clinicas.find((c) => c.id === a.clinicaId) ?? {};
    const rt = (db.responsaveisTecnicos ?? []).find((r) => r.clinicaId === clinica.id && !r.vigenciaFim);
    const rtUsuario = rt && usuario(rt.usuarioId);
    const peso = db.pesagens.filter((x) => x.atendimentoId === a.id).sort((x, y) => y.dataHora.localeCompare(x.dataHora))[0];
    const base = {
      atendimentoId: a.id, numeroAtendimento: a.numero, emitidoEm: agora(), prescritor: pessoa(req.usuario),
      clinica: { nome: clinica.nome, ies: clinica.ies, endereco: clinica.logradouro, cidade: clinica.cidade, uf: clinica.uf, telefone: clinica.telefone, cnpj: clinica.cnpj, logoId: clinica.logoId ?? null, rt: rtUsuario ? pessoa(rtUsuario) : null },
      paciente: { nome: animal.nome, prontuario: animal.prontuario, especie: animal.especieDescricao || animal.especie, raca: animal.raca, sexo: animal.sexo, nascimento: animal.nascimento, pesoKg: peso?.pesoKg ?? a.pesoKg ?? null },
      responsavel: { nome: resp?.nome, cpf: resp?.cpf, telefone: resp?.telefone, endereco: [resp?.logradouro, resp?.numero, resp?.complemento, resp?.bairro].filter(Boolean).join(', '), municipio: resp?.municipio, uf: resp?.uf },
    };
    const grupos = [['Simples', itens.filter((p) => !p.controleEspecial)], ['Controle especial', itens.filter((p) => p.controleEspecial)]].filter(([, l]) => l.length);
    const criados = grupos.map(([tipo, lista]) => {
      const r = { id: proximoId(estado().receituarios), tipo, vias: tipo === 'Controle especial' ? ['Farmácia', 'Responsável'] : ['Responsável'], ...base, itens: lista.map((p) => ({ ...p })) };
      router.db.get('receituarios').push(r).write();
      return r;
    });
    atendimentoDb(a.id).assign({ historico: registrarHistorico(a, `Receituário emitido (${grupos.map((g) => g[0].toLowerCase()).join(' e ')})`, req) }).write();
    res.status(201).json(criados);
  });
  // ---------- RF-50: exames do atendimento e resultados anexados (podem chegar depois, mesmo com o atendimento validado) ----------
  const ICONE_ANEXO = (tipo) => (tipo === 'application/pdf' ? 'picture_as_pdf' : 'image');
  const descreverAnexos = (anexos) => {
    const pdf = anexos.filter((x) => x.tipo === 'application/pdf').length, img = anexos.length - pdf;
    return [pdf && `${pdf} PDF`, img && `${img} ${img === 1 ? 'imagem' : 'imagens'}`].filter(Boolean).join(' · ');
  };
  /** Anexos válidos (arquivos da categoria "exame" já enviados), sem repetição. */
  function montarAnexos(ids, req, existentes = []) {
    const db = estado();
    const novos = [];
    for (const id of ids ?? []) {
      if (!arquivoValido(db, id, 'exame')) return { erro: 'Arquivo do resultado não encontrado. Envie de novo.' };
      if (existentes.some((x) => x.arquivoId === id) || novos.some((x) => x.arquivoId === id)) continue;
      const m = db.arquivos.find((x) => x.id === id);
      novos.push({ arquivoId: id, nome: m.nome, tipo: m.tipo, tamanho: m.tamanho, enviadoEm: agora(), enviadoPor: pessoa(req.usuario) });
    }
    return { anexos: novos };
  }

  // exame criado a partir do atendimento: herda paciente e data; resultados anexados já na criação
  server.post('/exames', (req, res, next) => {
    const c = req.body ?? {};
    if (c.atendimentoId) {
      const a = estado().atendimentos.find((x) => x.id === Number(c.atendimentoId));
      if (!a) return recusar(res, 422, 'Atendimento não encontrado.', { campos: ['atendimentoId'] });
      Object.assign(c, { atendimentoId: a.id, animalId: a.animalId, data: c.data || hojeIso() });
    }
    const r = montarAnexos(c.anexos?.map((x) => x.arquivoId ?? x), req);
    if (r.erro) return recusar(res, 422, r.erro, { campos: ['anexos'] });
    c.anexos = r.anexos;
    c.nome = texto(c.nome);
    if (c.anexos.length) Object.assign(c, { pendente: false, icone: ICONE_ANEXO(c.anexos[0].tipo), info: texto(c.info) || descreverAnexos(c.anexos) });
    c.icone ||= c.pendente ? 'hourglass_top' : 'description';
    c.info = texto(c.info);
    c.pendente = !!c.pendente;
    c.situacao = c.anexos.length ? 'Resultado disponível' : c.pendente ? 'Solicitado' : 'Realizado';
    c.dataSolicitacao = c.dataSolicitacao ?? c.data ?? hojeIso();
    c.registradoPor = pessoa(req.usuario);
    next();
  });
  // alteração pela ficha não mexe nos anexos (têm rota própria)
  server.put(/^\/exames\/(\d+)$/, (req, res, next) => {
    const atual = estado().exames.find((x) => x.id === Number(req.params[0]));
    if (!atual) return recusar(res, 404, 'Exame não encontrado.');
    const protegidos = Object.fromEntries(['situacao', 'solicitacaoId', 'dataSolicitacao', 'solicitadoPor', 'validacao', 'motivoCancelamento', 'historicoSituacao', 'historicoAnexos'].filter((k) => atual[k] !== undefined).map((k) => [k, atual[k]]));
    req.body = { ...req.body, ...protegidos, anexos: atual.anexos ?? [], atendimentoId: atual.atendimentoId ?? null, registradoPor: atual.registradoPor ?? null };
    if (atual.situacao === 'Cancelado' && req.body.pendente) req.body.pendente = false;
    next();
  });
  server.patch(/^\/exames\/\d+$/, (req, res) => recusar(res, 405, 'Use PUT com o exame completo.'));
  server.delete(/^\/exames\/(\d+)$/, (req, res, next) => {
    const atual = estado().exames.find((x) => x.id === Number(req.params[0]));
    if (atual?.anexos?.length) return recusar(res, 409, 'Este exame tem resultado anexado e fica arquivado no prontuário. Remova os anexos antes, se foram enviados por engano.');
    next();
  });

  server.post(/^\/exames\/(\d+)\/anexos$/, (req, res) => {
    const exame = router.db.get('exames').find({ id: Number(req.params[0]) });
    const atual = exame.value();
    if (!atual) return recusar(res, 404, 'Exame não encontrado.');
    const ids = Array.isArray(req.body?.arquivoIds) ? req.body.arquivoIds : [req.body?.arquivoId];
    const r = montarAnexos(ids.filter(Boolean), req, atual.anexos ?? []);
    if (r.erro) return recusar(res, 422, r.erro);
    if (!r.anexos.length) return recusar(res, 422, 'Envie ao menos um arquivo.');
    const anexos = [...(atual.anexos ?? []), ...r.anexos];
    // texto gerado automaticamente acompanha os anexos; texto escrito pelo usuário é mantido
    const automatico = atual.pendente || !atual.info || atual.info === descreverAnexos(atual.anexos ?? []);
    const info = automatico ? descreverAnexos(anexos) : atual.info;
    if (atual.situacao === 'Cancelado') return recusar(res, 409, 'Exame cancelado não recebe resultado.');
    const historicoSituacao = [...(atual.historicoSituacao ?? []), { de: atual.situacao ?? 'Solicitado', para: 'Resultado disponível', dataHora: agora(), usuario: pessoa(req.usuario), motivo: 'Arquivo anexado' }];
    res.status(201).json(exame.assign({ anexos, pendente: false, situacao: 'Resultado disponível', historicoSituacao, icone: ICONE_ANEXO(anexos[0].tipo), info }).write());
  });

  server.delete(/^\/exames\/(\d+)\/anexos\/([0-9a-f-]{36})$/, (req, res) => {
    const exame = router.db.get('exames').find({ id: Number(req.params[0]) });
    const atual = exame.value();
    if (!atual) return recusar(res, 404, 'Exame não encontrado.');
    const removido = (atual.anexos ?? []).find((x) => x.arquivoId === req.params[1]);
    if (!removido) return recusar(res, 404, 'Anexo não encontrado.');
    const ehAutor = removido.enviadoPor?.id === req.usuario.id;
    if (!ehAutor && !ehVeterinario(req.usuario) && !temPerfil(req.usuario, ['admin'])) return recusar(res, 403, 'Só quem anexou, o professor ou o administrador remove o anexo.');
    const anexos = atual.anexos.filter((x) => x !== removido);
    // o arquivo continua guardado; o histórico registra a remoção
    const historicoAnexos = [...(atual.historicoAnexos ?? []), { acao: 'Anexo removido', arquivoId: removido.arquivoId, nome: removido.nome, dataHora: agora(), usuario: pessoa(req.usuario) }];
    const automatico = atual.info === descreverAnexos(atual.anexos);
    const info = automatico ? (anexos.length ? descreverAnexos(anexos) : 'Sem resultado anexado') : atual.info;
    res.json(exame.assign({ anexos, historicoAnexos, ...(anexos.length ? {} : { situacao: 'Realizado' }), icone: anexos.length ? ICONE_ANEXO(anexos[0].tipo) : 'description', info }).write());
  });

  server.all(/^\/receituarios\/\d+$/, (req, res, next) => (['PUT', 'PATCH', 'DELETE'].includes(req.method) ? recusar(res, 409, 'Receituário emitido não é alterado nem apagado.') : next()));
  server.post('/receituarios', (req, res) => recusar(res, 405, 'Emita pelo atendimento.'));
}

module.exports = { semear, registrar, SECOES };
