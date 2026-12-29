// Requisitos da v1.6 que complementam o prontuário: trilha de auditoria (RNF-05, RF-47), agenda (RF-56), retorno
// programado (RF-53), avisos por WhatsApp (RF-51, RF-52, RF-61, RNF-20), exames solicitados (RF-55), responsáveis do
// animal (RF-54), TCLE e relato de caso (RF-29, RF-31), exportação anonimizada (RF-39, RNF-12), histórico da prescrição
// (RF-16) e atualização do catálogo (RNF-18). Em produção estas regras ficam na API real.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { semAcentoTrim } = require('./texto');
const { capturarCorpo } = require('./captura');

const ARQUIVO_AUDITORIA = path.join(__dirname, 'auditoria.jsonl'); // só recebe linhas novas: nunca é reescrito
const agora = () => new Date().toISOString();
const { diaLocal, hojeIso } = require('./datas');
const texto = (v) => String(v ?? '').trim();
const preenchido = (v) => texto(v) !== '';
const temPerfil = (u, perfis) => !!u && u.perfis.some((p) => perfis.includes(p.perfil));
const crmvAtivo = (u) => !!u && u.ativo !== false && u.crmv?.situacao === 'ATIVO';
const ehVeterinario = (u) => temPerfil(u, ['professor', 'rt']) && crmvAtivo(u);
const pessoa = (u) => ({ id: u.id, nome: u.nome, crmv: u?.crmv ? `CRMV-${u.crmv.uf} ${u.crmv.numero}` : null });
const somarDias = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const minutos = (hhmm) => { const [h, m] = String(hhmm ?? '').split(':').map(Number); return h * 60 + (m || 0); };
const soDigitos = (v) => String(v ?? '').replace(/\D/g, '');

const SITUACOES_AGENDA = ['A agendar', 'Agendado', 'Avisado', 'Confirmado', 'Remarcar', 'Compareceu', 'Faltou', 'Cancelado'];
const SITUACOES_ABERTAS = ['A agendar', 'Agendado', 'Avisado', 'Confirmado', 'Remarcar'];
const SITUACOES_EXAME = ['Solicitado', 'Realizado', 'Resultado disponível', 'Cancelado'];
const STATUS_MENSAGEM = ['Na fila', 'Enviada', 'Entregue', 'Lida', 'Respondida', 'Falhou'];
const CAMPOS_MODELO = ['responsavel', 'animal', 'data', 'hora', 'clinica'];
const MODELOS_PADRAO = [
  { nome: 'Aviso de consulta ou retorno', ativo: true, texto: 'Olá, {responsavel}! A {clinica} lembra que {animal} tem horário em {data} às {hora}. Responda 1 para confirmar, 2 para pedir outro horário ou 3 para cancelar.' },
  { nome: 'Nova tentativa de aviso', ativo: true, texto: 'Olá, {responsavel}. Não conseguimos confirmar o horário de {animal} em {data} às {hora} na {clinica}. Pode nos responder esta mensagem?' },
];
const PADRAO_MENSAGENS = { antecedenciaDias: 2, horaInicio: '08:00', horaFim: '18:00', tentativas: 1, intervaloRetentativaMin: 60, automatico: true };
const PADRAO_AGENDA = { duracaoMin: 30 };
const CAMPOS_PROTEGIDOS_CATALOGO = ['doseMinima', 'doseMaxima', 'posologia', 'observacao', 'controleEspecial'];
const MASCARAR = ['senha', 'novaSenha', 'token'];

/** Cria coleções e listas novas e completa dados antigos (chamado antes de o json-server criar as rotas). */
function semear(db) {
  let mudou = false;
  for (const c of ['agenda', 'mensagens', 'modelosMensagem', 'prescricaoEventos', 'catalogoAtualizacoes']) if (!db[c]) { db[c] = []; mudou = true; }
  db.config ??= {};
  db.config.migracoes ??= {};
  db.dominios ??= {};
  // RF-60: a anamnese D tem 9 sistemas (as listas antigas tinham 22). Roda uma vez; depois a lista é editável em Listas e faixas.
  if (!db.config.migracoes.sistemasAnamnese9) {
    if (Array.isArray(db.dominios.sistemasAnamnese) && db.dominios.sistemasAnamnese.length > 9) db.dominios.sistemasAnamnese = db.dominios.sistemasAnamnese.slice(0, 9);
    db.config.migracoes.sistemasAnamnese9 = true; mudou = true;
  }
  if (!db.modelosMensagem.length) { db.modelosMensagem = MODELOS_PADRAO.map((m, i) => ({ id: i + 1, ...m })); mudou = true; }
  // exames antigos ganham a situação do RF-55
  for (const e of db.exames ?? []) {
    if (!e.situacao) { e.situacao = e.anexos?.length ? 'Resultado disponível' : e.pendente ? 'Solicitado' : 'Realizado'; mudou = true; }
  }
  // animais: outros responsáveis (RF-54)
  for (const a of db.animais ?? []) {
    if (!Array.isArray(a.outrosResponsaveis)) { a.outrosResponsaveis = []; a.historicoPrincipal = a.historicoPrincipal ?? []; mudou = true; }
  }
  // RF-29: o TCLE do paciente passa a valer só com o termo anexado num atendimento (data, versão e arquivo). A marcação antiga,
  // feita sem arquivo, fica guardada em `tcleDeclarado` para a clínica saber quais termos precisa anexar.
  if (!db.config.migracoes.tcleComArquivo) {
    for (const a of db.animais ?? []) {
      const c = a.consentimento;
      if (!c?.tcle || (db.atendimentos ?? []).some((x) => x.animalId === a.id && x.tcle?.assinado && x.tcle.arquivoId)) continue;
      a.consentimento = { ...c, tcle: false, tcleDeclarado: true };
    }
    db.config.migracoes.tcleComArquivo = true; mudou = true;
  }
  // responsáveis: consentimento de contato (RF-61). Sem registro = não aceitou.
  for (const r of db.responsaveis ?? []) {
    if (!r.avisosWhatsapp) { r.avisosWhatsapp = { aceita: false, data: null }; mudou = true; }
  }
  return mudou;
}

function registrar(server, router, { usuarios }) {
  const estado = () => router.db.getState();
  const recusar = (res, status, message, extra) => res.status(status).json({ message, ...(extra ?? {}) });
  const proximoId = (lista) => Math.max(0, ...lista.map((x) => Number(x.id)).filter(Number.isFinite)) + 1;
  const col = (nome) => router.db.get(nome);
  const usuario = (id) => usuarios.find((u) => u.id === Number(id));
  const animalDe = (id) => estado().animais.find((a) => a.id === Number(id));
  const principalDe = (animal) => animal && estado().responsaveis.find((r) => r.id === animal.responsavelId);
  const clinicaDe = (id) => estado().clinicas.find((c) => c.id === id);
  const configMensagens = (clinicaId) => ({ ...PADRAO_MENSAGENS, ...clinicaDe(clinicaId)?.mensagens });
  const configAgenda = (clinicaId) => ({ ...PADRAO_AGENDA, ...clinicaDe(clinicaId)?.agenda });
  const prazoRetorno = (clinicaId) => Number(clinicaDe(clinicaId)?.retornoDiasMaximo) || Number(estado().config?.atendimento?.retornoDiasMaximo) || 30;
  const perfilAtivo = (req) => req.usuario?.perfis?.[0]?.perfil;
  const ehAdmin = (req) => temPerfil(req.usuario, ['admin']);

  // =====================================================================================================
  // Trilha de auditoria (RNF-05, RF-47): arquivo só de acréscimo, com usuário, data e hora, ação (leituras do prontuário
  // inclusive) e antes/depois
  // =====================================================================================================
  let seqAuditoria = 0;
  try { seqAuditoria = fs.readFileSync(ARQUIVO_AUDITORIA, 'utf8').split('\n').filter(Boolean).length; } catch { /* ainda não existe */ }
  const NAO_AUDITAR = /^\/(auth|auditoria|notificacoes|arquivos|retornos-previstos|quadro|exportacao)(\/|$)|^\/animais\/\d+\/respons|^\/agenda\/\d+\/avisar$|^\/mensagens\/\d+\/resposta$|^\/atendimentos\/\d+\/pendencias$/; // pendencias: só consulta, não altera nada

  function limpar(valor) {
    if (Array.isArray(valor)) return valor.length > 30 ? [`(${valor.length} itens)`] : valor.map(limpar);
    if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).filter(([k]) => !MASCARAR.includes(k)).map(([k, v]) => [k, limpar(v)]));
    return typeof valor === 'string' && valor.length > 300 ? `${valor.slice(0, 300)}…` : valor;
  }
  function diferenca(antes, depois) {
    if (!antes || !depois || typeof antes !== 'object' || typeof depois !== 'object') return null;
    const out = {};
    for (const k of new Set([...Object.keys(antes), ...Object.keys(depois)])) {
      if (MASCARAR.includes(k)) continue;
      if (JSON.stringify(antes[k]) !== JSON.stringify(depois[k])) out[k] = { antes: limpar(antes[k]), depois: limpar(depois[k]) };
    }
    return out;
  }
  /** Grava um evento (também usado por exportações, envio de mensagens e troca de responsável principal). */
  function auditar(req, acao, dados = {}) {
    const u = req.usuario;
    const e = {
      id: ++seqAuditoria, dataHora: agora(), usuario: u ? { id: u.id, nome: u.nome } : null, perfil: req.perfilAtivo ?? perfilAtivo(req) ?? null,
      clinicaId: req.clinicaId ?? null, acao, ...dados,
    };
    try { fs.appendFileSync(ARQUIVO_AUDITORIA, `${JSON.stringify(e)}\n`); } catch (err) { console.error('[auditoria] falha ao gravar:', err.message); }
    return e;
  }
  const lerAuditoria = () => {
    try { return fs.readFileSync(ARQUIVO_AUDITORIA, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
  };

  server.use((req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || NAO_AUDITAR.test(req.path)) return next();
    const [, colecao, idTexto, acaoRota] = req.path.split('/');
    const id = /^\d+$/.test(idTexto ?? '') ? Number(idTexto) : null;
    const lista = Array.isArray(estado()[colecao]) ? estado()[colecao] : [];
    // o id da clínica é texto ("lda"); os demais são números
    const antes = idTexto && !acaoRota ? JSON.parse(JSON.stringify(lista.find((x) => String(x.id) === idTexto) ?? null)) : null;
    capturarCorpo(res, (corpo) => {
      const ref = corpo && !Array.isArray(corpo) ? corpo : null;
      const registro = ref ?? antes ?? {};
      const animalId = colecao === 'animais' ? (id ?? ref?.id) : registro.animalId ?? (colecao === 'atendimentos' && id ? estado().atendimentos.find((a) => a.id === id)?.animalId : undefined) ?? null;
      const acao = req.query.rascunho ? 'Alterou (rascunho automático)' : req.method === 'POST' && !idTexto ? 'Criou' : req.method === 'DELETE' ? 'Excluiu' : (id || antes) && !acaoRota ? 'Alterou' : `Executou ${acaoRota ?? idTexto ?? colecao}`;
      auditar(req, acao, {
        metodo: req.method, rota: req.path, colecao: colecao ?? null, registroId: id ?? ref?.id ?? null,
        numero: registro.numero ?? null, animalId, mudancas: antes && ref ? diferenca(antes, ref) : null,
      });
    });
    next();
  });

  /** Leituras do prontuário que entram na trilha: ficha do animal, atendimento, receituário e arquivos de exame ou TCLE. */
  function leituraDoProntuario(caminho) {
    const db = estado();
    let m = caminho.match(/^\/animais\/(\d+)$/);
    if (m) return { acao: 'Consultou a ficha', colecao: 'animais', registroId: Number(m[1]), animalId: Number(m[1]) };
    m = caminho.match(/^\/atendimentos\/(?:numero\/([A-Za-z0-9-]+)|(\d+))$/);
    if (m) {
      const a = db.atendimentos.find((x) => (m[1] ? x.numero === m[1] : x.id === Number(m[2])));
      return a && { acao: 'Consultou o atendimento', colecao: 'atendimentos', registroId: a.id, numero: a.numero, animalId: a.animalId };
    }
    m = caminho.match(/^\/receituarios\/(\d+)$/);
    if (m) {
      const r = db.receituarios.find((x) => x.id === Number(m[1]));
      return r && { acao: 'Consultou o receituário', colecao: 'receituarios', registroId: r.id, numero: r.numeroAtendimento, animalId: db.atendimentos.find((x) => x.id === r.atendimentoId)?.animalId ?? null };
    }
    m = caminho.match(/^\/arquivos\/([0-9a-f-]{36})\/conteudo$/);
    if (m) {
      const exame = db.exames.find((e) => (e.anexos ?? []).some((x) => x.arquivoId === m[1]));
      if (exame) return { acao: 'Abriu o resultado de exame', colecao: 'exames', registroId: exame.id, animalId: exame.animalId };
      const termo = db.atendimentos.find((x) => x.tcle?.arquivoId === m[1]);
      if (termo) return { acao: 'Abriu o TCLE', colecao: 'atendimentos', registroId: termo.id, numero: termo.numero, animalId: termo.animalId };
    }
    return null;
  }
  server.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    const lido = leituraDoProntuario(req.path);
    if (lido) res.on('finish', () => { if (res.statusCode < 400) auditar(req, lido.acao, { metodo: 'GET', rota: req.path, numero: null, mudancas: null, ...lido }); });
    next();
  });

  server.get('/auditoria', (req, res) => {
    if (!ehAdmin(req)) return recusar(res, 403, 'A trilha de auditoria é aberta só para o administrador do sistema.');
    const de = texto(req.query.de), ate = texto(req.query.ate), u = semAcentoTrim(req.query.usuario), p = semAcentoTrim(req.query.prontuario), acao = semAcentoTrim(req.query.acao);
    const animais = estado().animais;
    let animalIds = null;
    if (p) animalIds = new Set(animais.filter((a) => semAcentoTrim(a.prontuario) === p || semAcentoTrim(a.nome).includes(p) || String(a.id) === p).map((a) => a.id));
    const todos = lerAuditoria().filter((e) => (!de || diaLocal(e.dataHora) >= de) && (!ate || diaLocal(e.dataHora) <= ate)
      && (!u || semAcentoTrim(e.usuario?.nome).includes(u)) && (!acao || semAcentoTrim(e.acao).includes(acao))
      && (!animalIds || animalIds.has(e.animalId)));
    const limite = Math.min(500, Number(req.query.limite) || 100);
    const pagina = Math.max(1, Number(req.query.pagina) || 1);
    const ordenado = todos.reverse();
    const nomes = new Map(animais.map((a) => [a.id, a]));
    res.json({
      total: ordenado.length,
      itens: ordenado.slice((pagina - 1) * limite, pagina * limite).map((e) => ({ ...e, animal: e.animalId ? (nomes.get(e.animalId)?.nome ?? null) : null, prontuario: e.animalId ? (nomes.get(e.animalId)?.prontuario ?? null) : null })),
    });
  });
  server.all('/auditoria', (req, res) => recusar(res, 405, 'A trilha de auditoria não pode ser alterada.'));

  // =====================================================================================================
  // RF-16: histórico da prescrição (quem mudou, quando e o quê) e código de verificação do receituário (RNF-07)
  // =====================================================================================================
  const CAMPOS_ROTULO = { medicamento: 'medicamento', apresentacao: 'apresentação', concentracao: 'concentração', doseValor: 'dose', doseUnidade: 'unidade da dose', via: 'via', frequencia: 'frequência', duracao: 'duração', quantidadeTotal: 'quantidade total', observacao: 'observação', situacao: 'situação' };
  server.use((req, res, next) => {
    const m = req.path.match(/^\/prescricoes(?:\/(\d+))?$/);
    const assinar = req.path.match(/^\/atendimentos\/(\d+)\/assinar-prescricao$/);
    if (!(m || assinar) || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    const antes = m?.[1] ? JSON.parse(JSON.stringify(estado().prescricoes.find((p) => p.id === Number(m[1])) ?? null)) : null;
    const rascunhosAntes = assinar ? estado().prescricoes.filter((p) => p.atendimentoId === Number(assinar[1]) && p.situacao === 'Rascunho').map((p) => p.id) : [];
    capturarCorpo(res, (corpo) => {
      const registrar1 = (prescricaoId, atendimentoId, acao, mudancas) => col('prescricaoEventos').push({
        id: proximoId(estado().prescricaoEventos), prescricaoId, atendimentoId, acao, dataHora: agora(), usuario: pessoa(req.usuario), mudancas,
      }).write();
      if (assinar) { for (const id of rascunhosAntes) registrar1(id, Number(assinar[1]), 'Assinou', null); return; }
      if (req.method === 'DELETE') { if (antes) registrar1(antes.id, antes.atendimentoId, 'Excluiu o item', { medicamento: antes.medicamento }); return; }
      if (!corpo?.id) return;
      if (req.method === 'POST') return registrar1(corpo.id, corpo.atendimentoId, corpo.situacao === 'Assinada' ? 'Criou e assinou' : 'Criou o item (rascunho)', { medicamento: corpo.medicamento });
      const d = diferenca(antes, corpo) ?? {};
      const mudancas = Object.fromEntries(Object.entries(d).filter(([k]) => CAMPOS_ROTULO[k]).map(([k, v]) => [CAMPOS_ROTULO[k], v]));
      if (Object.keys(mudancas).length) registrar1(corpo.id, corpo.atendimentoId, corpo.situacao === 'Assinada' ? 'Alterou e assinou' : 'Alterou', mudancas);
    });
    next();
  });
  server.get(/^\/atendimentos\/(\d+)\/prescricao-eventos$/, (req, res) => {
    res.json(estado().prescricaoEventos.filter((e) => e.atendimentoId === Number(req.params[0])).sort((a, b) => b.dataHora.localeCompare(a.dataHora)));
  });
  /** Código de verificação do receituário emitido: calculado sobre o conteúdo imutável (RNF-07). */
  const SEGREDO_VERIFICACAO = process.env.TOKEN_SECRET ?? 'segredo-somente-para-desenvolvimento';
  const codigoReceituario = (r) => crypto.createHmac('sha256', SEGREDO_VERIFICACAO)
    .update(JSON.stringify({ id: r.id, tipo: r.tipo, emitidoEm: r.emitidoEm, prescritor: r.prescritor, itens: r.itens.map((i) => [i.id, i.medicamento, i.dose, i.via, i.frequencia, i.duracao]) }))
    .digest('hex').slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1-');
  server.get(/^\/receituarios\/(\d+)\/verificacao$/, (req, res) => {
    const r = estado().receituarios.find((x) => x.id === Number(req.params[0]));
    if (!r) return recusar(res, 404, 'Receituário não encontrado.');
    res.json({ codigo: codigoReceituario(r), emitidoEm: r.emitidoEm, integro: true });
  });
  server.get(/^\/receituarios\/verificar\/([A-Z0-9-]{12,20})$/, (req, res) => {
    const r = estado().receituarios.find((x) => codigoReceituario(x) === req.params[0]);
    if (!r) return recusar(res, 404, 'Código não confere com nenhum receituário emitido. O documento pode ter sido alterado.');
    res.json({ id: r.id, tipo: r.tipo, emitidoEm: r.emitidoEm, prescritor: r.prescritor, numeroAtendimento: r.numeroAtendimento, paciente: r.paciente.nome });
  });

  // =====================================================================================================
  // RF-54: responsáveis do animal (um principal e outros com vínculo)
  // =====================================================================================================
  const vinculos = () => estado().dominios.vinculosResponsavel ?? ['Tutor', 'Familiar', 'Cuidador', 'ONG ou prefeitura', 'Outro'];
  const doAnimal = (db, a) => ({
    principal: db.responsaveis.find((r) => r.id === a.responsavelId) ?? null,
    outros: (a.outrosResponsaveis ?? []).map((o) => ({ ...o, responsavel: db.responsaveis.find((r) => r.id === o.responsavelId) ?? null })),
    historico: (a.historicoPrincipal ?? []).slice().reverse(),
    vinculos: vinculos(),
  });
  const gravarAnimal = (id, parcial) => col('animais').find({ id }).assign(parcial).write();
  const nomeResp = (id) => estado().responsaveis.find((r) => r.id === id)?.nome ?? `#${id}`;

  function trocarPrincipal(req, animal, novoId, vinculoAnterior, motivo) {
    const outros = (animal.outrosResponsaveis ?? []).filter((o) => o.responsavelId !== novoId);
    const anterior = animal.responsavelId;
    if (anterior && anterior !== novoId && !outros.some((o) => o.responsavelId === anterior)) outros.push({ responsavelId: anterior, vinculo: vinculoAnterior || 'Outro' });
    const evento = { em: agora(), por: pessoa(req.usuario), anteriorId: anterior ?? null, anterior: anterior ? nomeResp(anterior) : null, novoId, novo: nomeResp(novoId), motivo: texto(motivo) || null };
    gravarAnimal(animal.id, { responsavelId: novoId, outrosResponsaveis: outros, historicoPrincipal: [...(animal.historicoPrincipal ?? []), evento] });
    auditar(req, 'Trocou o responsável principal', { colecao: 'animais', registroId: animal.id, animalId: animal.id, mudancas: { responsavelId: { antes: evento.anterior, depois: evento.novo } } });
    return evento;
  }

  server.get(/^\/animais\/(\d+)\/responsaveis$/, (req, res) => {
    const a = animalDe(req.params[0]);
    if (!a) return recusar(res, 404, 'Paciente não encontrado.');
    res.json(doAnimal(estado(), a));
  });
  server.post(/^\/animais\/(\d+)\/responsaveis$/, (req, res) => {
    const a = animalDe(req.params[0]);
    if (!a) return recusar(res, 404, 'Paciente não encontrado.');
    const rid = Number(req.body?.responsavelId);
    if (!estado().responsaveis.some((r) => r.id === rid && r.ativo !== false)) return recusar(res, 422, 'Responsável não encontrado.', { campos: ['responsavelId'] });
    if (rid === a.responsavelId) return recusar(res, 422, 'Esta pessoa já é o responsável principal.', { campos: ['responsavelId'] });
    if ((a.outrosResponsaveis ?? []).some((o) => o.responsavelId === rid)) return recusar(res, 422, 'Esta pessoa já está na lista de responsáveis.', { campos: ['responsavelId'] });
    const vinculo = texto(req.body?.vinculo);
    if (!vinculos().includes(vinculo)) return recusar(res, 422, 'Escolha o vínculo (tutor, familiar, cuidador, ONG ou prefeitura, outro).', { campos: ['vinculo'] });
    gravarAnimal(a.id, { outrosResponsaveis: [...(a.outrosResponsaveis ?? []), { responsavelId: rid, vinculo }] });
    auditar(req, 'Incluiu outro responsável', { colecao: 'animais', registroId: a.id, animalId: a.id, mudancas: { outroResponsavel: { antes: null, depois: `${nomeResp(rid)} (${vinculo})` } } });
    res.status(201).json(doAnimal(estado(), animalDe(a.id)));
  });
  server.delete(/^\/animais\/(\d+)\/responsaveis\/(\d+)$/, (req, res) => {
    const a = animalDe(req.params[0]);
    if (!a) return recusar(res, 404, 'Paciente não encontrado.');
    const rid = Number(req.params[1]);
    if (rid === a.responsavelId) return recusar(res, 409, 'O responsável principal só pode ser retirado depois de indicar outro principal.');
    if (!(a.outrosResponsaveis ?? []).some((o) => o.responsavelId === rid)) return recusar(res, 404, 'Responsável não está na lista deste paciente.');
    gravarAnimal(a.id, { outrosResponsaveis: a.outrosResponsaveis.filter((o) => o.responsavelId !== rid) });
    auditar(req, 'Retirou outro responsável', { colecao: 'animais', registroId: a.id, animalId: a.id, mudancas: { outroResponsavel: { antes: nomeResp(rid), depois: null } } });
    res.json(doAnimal(estado(), animalDe(a.id)));
  });
  server.post(/^\/animais\/(\d+)\/responsavel-principal$/, (req, res) => {
    const a = animalDe(req.params[0]);
    if (!a) return recusar(res, 404, 'Paciente não encontrado.');
    const rid = Number(req.body?.responsavelId);
    if (!estado().responsaveis.some((r) => r.id === rid && r.ativo !== false)) return recusar(res, 422, 'Escolha o novo responsável principal.', { campos: ['responsavelId'] });
    if (rid === a.responsavelId) return recusar(res, 422, 'Esta pessoa já é o responsável principal.', { campos: ['responsavelId'] });
    const vinc = texto(req.body?.vinculoAnterior);
    if (vinc && !vinculos().includes(vinc)) return recusar(res, 422, 'Vínculo inválido.', { campos: ['vinculoAnterior'] });
    trocarPrincipal(req, a, rid, vinc, req.body?.motivo);
    res.json(doAnimal(estado(), animalDe(a.id)));
  });
  // O formulário do paciente grava o animal inteiro: preserva a lista de outros responsáveis e registra a troca do principal.
  server.put(/^\/animais\/(\d+)$/, (req, res, next) => {
    const a = animalDe(req.params[0]);
    if (!a || !req.body) return next();
    const novoPrincipal = Number(req.body.responsavelId);
    req.body.outrosResponsaveis = a.outrosResponsaveis ?? [];
    req.body.historicoPrincipal = a.historicoPrincipal ?? [];
    if (novoPrincipal && novoPrincipal !== a.responsavelId) {
      const evento = { em: agora(), por: pessoa(req.usuario), anteriorId: a.responsavelId ?? null, anterior: a.responsavelId ? nomeResp(a.responsavelId) : null, novoId: novoPrincipal, novo: nomeResp(novoPrincipal), motivo: null };
      req.body.historicoPrincipal = [...req.body.historicoPrincipal, evento];
      req.body.outrosResponsaveis = req.body.outrosResponsaveis.filter((o) => o.responsavelId !== novoPrincipal);
      if (a.responsavelId && !req.body.outrosResponsaveis.some((o) => o.responsavelId === a.responsavelId)) req.body.outrosResponsaveis.push({ responsavelId: a.responsavelId, vinculo: 'Outro' });
    }
    next();
  });
  server.patch(/^\/animais\/\d+$/, (req, res, next) => { delete req.body?.outrosResponsaveis; delete req.body?.historicoPrincipal; next(); });

  // RF-29: o cadastro do paciente grava só as autorizações (pesquisa e ensino). O TCLE vem de POST /atendimentos/:id/tcle, com o arquivo.
  server.use((req, res, next) => {
    const m = req.path.match(/^\/animais(?:\/(\d+))?$/);
    if (!m || !['POST', 'PUT', 'PATCH'].includes(req.method) || !req.body) return next();
    const atual = m[1] ? animalDe(m[1])?.consentimento : null;
    const c = req.body.consentimento ?? atual ?? {};
    req.body.consentimento = { tcle: !!atual?.tcle, pesquisa: !!c.pesquisa, ensino: !!c.ensino, ...(atual?.tcleDeclarado ? { tcleDeclarado: true } : {}) };
    next();
  });

  // consentimento de contato do responsável (RF-61): guarda a data da decisão
  server.use((req, res, next) => {
    if (!/^\/responsaveis(\/\d+)?$/.test(req.path) || !['POST', 'PUT'].includes(req.method) || !req.body) return next();
    const atual = req.method === 'PUT' ? estado().responsaveis.find((r) => r.id === Number(req.path.split('/')[2])) : null;
    const aceita = req.body.avisosWhatsapp?.aceita ?? atual?.avisosWhatsapp?.aceita ?? false;
    const mudou = !atual || !!atual.avisosWhatsapp?.aceita !== !!aceita;
    req.body.avisosWhatsapp = { aceita: !!aceita, data: mudou ? agora() : (atual.avisosWhatsapp?.data ?? null) };
    next();
  });

  // =====================================================================================================
  // RF-55: exames solicitados com situação própria
  // =====================================================================================================
  const situacaoDoExame = (e) => e.situacao ?? (e.anexos?.length ? 'Resultado disponível' : e.pendente ? 'Solicitado' : 'Realizado');
  const emAberto = (e) => ['Solicitado', 'Realizado'].includes(situacaoDoExame(e)) && e.validacao?.status !== 'Recusada';

  server.post(/^\/atendimentos\/(\d+)\/solicitar-exames$/, (req, res) => {
    const a = estado().atendimentos.find((x) => x.id === Number(req.params[0]));
    if (!a) return recusar(res, 404, 'Atendimento não encontrado.');
    if (!temPerfil(req.usuario, ['aluno', 'professor', 'rt'])) return recusar(res, 403, 'Só aluno, professor ou médico-veterinário solicita exames.');
    if (a.status === 'Validado') return recusar(res, 409, 'Atendimento validado: não recebe nova solicitação.');
    if (a.status === 'Em revisão' && !ehVeterinario(req.usuario)) return recusar(res, 409, 'O atendimento está em revisão pelo professor.');
    const nomes = [...new Set((Array.isArray(req.body?.exames) ? req.body.exames : []).map(texto).filter(Boolean))];
    if (!nomes.length) return recusar(res, 422, 'Escolha ao menos um exame.', { campos: ['exames'] });
    const tipos = new Map((estado().tiposExame ?? estado().examesCatalogo ?? []).map((t) => [semAcentoTrim(t.nome), t]));
    const solicitacaoId = proximoId(estado().exames.map((e) => ({ id: e.solicitacaoId ?? 0 })));
    const porAluno = temPerfil(req.usuario, ['aluno']);
    const criados = nomes.map((nome) => {
      const e = {
        id: proximoId(estado().exames), animalId: a.animalId, atendimentoId: a.id, nome, data: hojeIso(), pendente: true, icone: 'hourglass_top', info: 'Solicitado', anexos: [],
        situacao: 'Solicitado', solicitacaoId, dataSolicitacao: hojeIso(), solicitadoPor: pessoa(req.usuario), observacao: texto(req.body?.observacao),
        validacao: porAluno ? { status: 'Pendente' } : { status: 'Dispensada' }, catalogoId: tipos.get(semAcentoTrim(nome))?.id ?? null,
      };
      col('exames').push(e).write();
      return e;
    });
    res.status(201).json(criados);
  });
  server.post(/^\/exames\/(\d+)\/situacao$/, (req, res) => {
    const ex = col('exames').find({ id: Number(req.params[0]) });
    const e = ex.value();
    if (!e) return recusar(res, 404, 'Exame não encontrado.');
    if (!temPerfil(req.usuario, ['recepcao', 'aluno', 'professor', 'rt', 'admin'])) return recusar(res, 403, 'Sem permissão para alterar a situação do exame.');
    const nova = texto(req.body?.situacao);
    if (!SITUACOES_EXAME.includes(nova)) return recusar(res, 422, 'Situação inválida.', { campos: ['situacao'] });
    if (nova === 'Resultado disponível' && !(e.anexos ?? []).length) return recusar(res, 422, 'A situação muda para "resultado disponível" quando um arquivo é anexado.', { campos: ['situacao'] });
    if (nova === 'Cancelado' && !preenchido(req.body?.motivo)) return recusar(res, 422, 'Informe o motivo do cancelamento.', { campos: ['motivo'] });
    if (situacaoDoExame(e) === 'Cancelado') return recusar(res, 409, 'Exame cancelado não muda de situação.');
    const historico = [...(e.historicoSituacao ?? []), { de: situacaoDoExame(e), para: nova, dataHora: agora(), usuario: pessoa(req.usuario), motivo: texto(req.body?.motivo) || null }];
    res.json(ex.assign({ situacao: nova, pendente: nova === 'Solicitado', motivoCancelamento: nova === 'Cancelado' ? texto(req.body.motivo) : null, historicoSituacao: historico }).write());
  });
  server.post(/^\/exames\/(\d+)\/validar-pedido$/, (req, res) => {
    const ex = col('exames').find({ id: Number(req.params[0]) });
    const e = ex.value();
    if (!e) return recusar(res, 404, 'Exame não encontrado.');
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV valida o pedido do aluno.');
    const aceita = req.body?.aceita !== false;
    if (!aceita && !preenchido(req.body?.motivo)) return recusar(res, 422, 'Informe o motivo da recusa.', { campos: ['motivo'] });
    const base = { validacao: { status: aceita ? 'Validada' : 'Recusada', por: pessoa(req.usuario), em: agora(), motivo: aceita ? null : texto(req.body.motivo) } };
    res.json(ex.assign(aceita ? base : { ...base, situacao: 'Cancelado', pendente: false, motivoCancelamento: `Pedido recusado pelo professor: ${texto(req.body.motivo)}` }).write());
  });
  server.get(/^\/animais\/(\d+)\/exames-abertos$/, (req, res) => {
    const db = estado();
    const atendimentos = new Map(db.atendimentos.map((a) => [a.id, a]));
    res.json(db.exames.filter((e) => e.animalId === Number(req.params[0]) && emAberto(e)).map((e) => ({
      id: e.id, nome: e.nome, situacao: situacaoDoExame(e), dataSolicitacao: e.dataSolicitacao ?? e.data, atendimentoId: e.atendimentoId ?? null,
      numero: atendimentos.get(e.atendimentoId)?.numero ?? null, validacao: e.validacao?.status ?? null,
    })).sort((a, b) => b.dataSolicitacao.localeCompare(a.dataSolicitacao)));
  });

  // =====================================================================================================
  // TCLE (RF-29) e relato de caso (RF-31)
  // =====================================================================================================
  server.post(/^\/atendimentos\/(\d+)\/tcle$/, (req, res) => {
    const a = col('atendimentos').find({ id: Number(req.params[0]) });
    const at = a.value();
    if (!at) return recusar(res, 404, 'Atendimento não encontrado.');
    if (!temPerfil(req.usuario, ['recepcao', 'aluno', 'professor', 'rt'])) return recusar(res, 403, 'Sem permissão para registrar o TCLE.');
    const data = texto(req.body?.data), versao = texto(req.body?.versaoTermo);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hojeIso()) return recusar(res, 422, 'Informe a data da assinatura (não pode ser futura).', { campos: ['data'] });
    if (!versao) return recusar(res, 422, 'Informe a versão do termo.', { campos: ['versaoTermo'] });
    const arquivoId = texto(req.body?.arquivoId);
    const meta = arquivoId && estado().arquivos.find((x) => x.id === arquivoId && x.categoria === 'tcle');
    if (!meta) return recusar(res, 422, 'Anexe o arquivo do TCLE assinado (PDF ou imagem).', { campos: ['arquivoId'] });
    const animal = animalDe(at.animalId);
    const principal = principalDe(animal);
    const tcle = {
      assinado: true, data, versaoTermo: versao, arquivoId, arquivoNome: meta.nome,
      responsavel: principal ? { id: principal.id, nome: principal.nome } : null, // só o responsável principal assina (proposta do analista)
      registradoPor: pessoa(req.usuario), registradoEm: agora(), substitui: at.tcle?.assinado ? { data: at.tcle.data, versaoTermo: at.tcle.versaoTermo, arquivoId: at.tcle.arquivoId } : null,
    };
    if (animal) { const { tcleDeclarado, ...c } = animal.consentimento ?? {}; gravarAnimal(animal.id, { consentimento: { ...c, tcle: true } }); }
    res.status(201).json(a.assign({ tcle }).write());
  });
  server.post(/^\/atendimentos\/(\d+)\/relato-caso$/, (req, res) => {
    const a = col('atendimentos').find({ id: Number(req.params[0]) });
    if (!a.value()) return recusar(res, 404, 'Atendimento não encontrado.');
    if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV marca o caso para relato.');
    const marcado = req.body?.marcado === true;
    if (typeof req.body?.marcado !== 'boolean') return recusar(res, 422, 'Informe Sim ou Não.', { campos: ['marcado'] });
    if (!preenchido(req.body?.justificativa)) return recusar(res, 422, 'Escreva a justificativa.', { campos: ['justificativa'] });
    res.json(a.assign({ relatoCaso: { marcado, justificativa: texto(req.body.justificativa), por: pessoa(req.usuario), em: agora() } }).write());
  });
  /** Lista filtrável dos casos marcados para relato e/ou autorizados (RF-31, RF-30). */
  server.get('/casos-relato', (req, res) => {
    if (!temPerfil(req.usuario, ['professor', 'rt', 'coord', 'pesquisador', 'admin'])) return recusar(res, 403, 'Sem permissão para consultar os casos.');
    const db = estado();
    const marcado = texto(req.query.marcado), autorizado = texto(req.query.autorizado), tcle = texto(req.query.tcle), q = semAcentoTrim(req.query.q);
    const animais = new Map(db.animais.map((x) => [x.id, x]));
    const lista = db.atendimentos.filter((a) => !req.query.clinicaId || a.clinicaId === req.query.clinicaId).map((a) => {
      const an = animais.get(a.animalId);
      const c = an?.consentimento ?? {};
      return {
        id: a.id, numero: a.numero, data: a.data, status: a.status, clinicaId: a.clinicaId, animalId: a.animalId, animal: an?.nome ?? '—', especie: an?.especieDescricao || an?.especie || '',
        diagnostico: a.diagnostico, marcado: a.relatoCaso?.marcado === true, justificativa: a.relatoCaso?.justificativa ?? null, marcadoPor: a.relatoCaso?.por?.nome ?? null,
        tcle: !!a.tcle?.assinado, tcleData: a.tcle?.data ?? null, tcleVersao: a.tcle?.versaoTermo ?? null, tcleArquivoId: a.tcle?.arquivoId ?? null,
        pesquisa: !!c.pesquisa, ensino: !!c.ensino,
      };
    }).filter((x) => (marcado === '' || String(x.marcado) === marcado) && (autorizado === '' || String(x.pesquisa || x.ensino) === autorizado)
      && (tcle === '' || String(x.tcle) === tcle) && (!q || [x.numero, x.animal, x.diagnostico].some((v) => semAcentoTrim(v).includes(q))))
      .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
    res.json({ total: lista.length, itens: lista.slice(0, 300) });
  });

  // =====================================================================================================
  // RF-56 e RF-53: agenda da clínica e retorno programado
  // =====================================================================================================
  const dadosAgenda = (it, db) => {
    const animal = db.animais.find((a) => a.id === it.animalId);
    const resp = animal && db.responsaveis.find((r) => r.id === animal.responsavelId);
    const prof = it.professorId ? usuario(it.professorId) : null;
    const msgs = db.mensagens.filter((m) => m.agendaId === it.id).sort((a, b) => b.id - a.id);
    return {
      ...it, animal: animal?.nome ?? '—', especie: animal?.especieDescricao || animal?.especie || '', responsavel: resp?.nome ?? '—', responsavelId: resp?.id ?? null,
      telefone: resp?.telefone ?? '', aceitaAvisos: !!resp?.avisosWhatsapp?.aceita, professor: prof?.nome ?? null,
      numeroOrigem: it.atendimentoOrigemId ? db.atendimentos.find((a) => a.id === it.atendimentoOrigemId)?.numero ?? null : null,
      ultimaMensagem: msgs[0] ? { id: msgs[0].id, status: msgs[0].status, em: msgs[0].criadaEm, resposta: msgs[0].resposta ?? null, motivoFalha: msgs[0].falha?.motivo ?? null } : null,
    };
  };
  const conflitoProfessor = (db, { clinicaId, professorId, data, hora, duracaoMin, ignorarId }) => {
    if (!professorId || !hora) return null;
    const ini = minutos(hora), fim = ini + duracaoMin;
    return db.agenda.find((x) => x.id !== ignorarId && x.clinicaId === clinicaId && x.professorId === professorId && x.data === data && x.hora
      && SITUACOES_ABERTAS.includes(x.situacao) && x.situacao !== 'A agendar' && ini < minutos(x.hora) + (x.duracaoMin ?? 30) && minutos(x.hora) < fim) ?? null;
  };
  function validarAgenda(req, c, atual) {
    const db = estado();
    const animal = animalDe(c.animalId ?? atual?.animalId);
    if (!animal) return { erro: 'Paciente não encontrado.', campos: ['animalId'] };
    const tipo = texto(c.tipo ?? atual?.tipo);
    if (!['Consulta', 'Retorno'].includes(tipo)) return { erro: 'Escolha consulta ou retorno.', campos: ['tipo'] };
    const data = texto(c.data ?? atual?.data);
    const hora = texto(c.hora ?? atual?.hora);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: 'Informe a data.', campos: ['data'] };
    if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { erro: 'Hora inválida (use HH:MM).', campos: ['hora'] };
    const professorId = c.professorId === null || c.professorId === '' ? null : Number(c.professorId ?? atual?.professorId) || null;
    if (professorId && !ehVeterinario(usuario(professorId)) && !temPerfil(usuario(professorId), ['professor', 'rt'])) return { erro: 'Professor inválido.', campos: ['professorId'] };
    const duracaoMin = Number(c.duracaoMin ?? atual?.duracaoMin) || configAgenda(req.clinicaId).duracaoMin;
    if (hora) {
      const outro = conflitoProfessor(db, { clinicaId: atual?.clinicaId ?? req.clinicaId, professorId, data, hora, duracaoMin, ignorarId: atual?.id });
      if (outro && c.encaixe !== true) return { conflito: outro, erro: `${usuario(professorId)?.nome ?? 'O professor'} já tem horário às ${outro.hora} neste dia. Marque como encaixe para manter os dois.` };
    }
    return { animal, tipo, data, hora: hora || null, professorId, duracaoMin, encaixe: !!(c.encaixe && hora && professorId) };
  }

  server.get('/agenda', (req, res) => {
    const db = estado();
    const de = texto(req.query.de) || hojeIso(), ate = texto(req.query.ate) || de;
    const prof = Number(req.query.professorId) || null, sit = texto(req.query.situacao);
    const lista = db.agenda.filter((x) => x.clinicaId === req.clinicaId && x.situacao !== 'A agendar' && x.data >= de && x.data <= ate && (!prof || x.professorId === prof) && (!sit || x.situacao === sit))
      .sort((a, b) => a.data.localeCompare(b.data) || String(a.hora ?? '99').localeCompare(String(b.hora ?? '99')));
    res.json(lista.map((x) => dadosAgenda(x, db)));
  });
  /** Fila "a agendar": retornos com previsão em X dias (e itens sem horário). */
  server.get('/agenda/a-agendar', (req, res) => {
    const db = estado();
    res.json(db.agenda.filter((x) => x.clinicaId === req.clinicaId && x.situacao === 'A agendar').sort((a, b) => a.data.localeCompare(b.data)).map((x) => dadosAgenda(x, db)));
  });
  server.get('/agenda/opcoes', (req, res) => {
    res.json({
      situacoes: SITUACOES_AGENDA, tipos: ['Consulta', 'Retorno'], config: configAgenda(req.clinicaId), mensagens: configMensagens(req.clinicaId),
      professores: usuarios.filter((u) => u.ativo !== false && u.perfis.some((p) => p.clinicaId === req.clinicaId && ['professor', 'rt'].includes(p.perfil))).map((u) => ({ id: u.id, nome: u.nome })),
    });
  });

  server.post('/agenda', (req, res) => {
    if (!temPerfil(req.usuario, ['recepcao', 'admin'])) return recusar(res, 403, 'A agenda é mantida pela recepção.');
    const v = validarAgenda(req, req.body ?? {}, null);
    if (v.erro) return recusar(res, v.conflito ? 409 : 422, v.erro, v.conflito ? { conflito: true } : { campos: v.campos });
    const db = estado();
    const item = {
      id: proximoId(db.agenda), clinicaId: req.clinicaId, animalId: v.animal.id, professorId: v.professorId, data: v.data, hora: v.hora, duracaoMin: v.duracaoMin, tipo: v.tipo,
      situacao: v.hora ? 'Agendado' : 'A agendar', encaixe: v.encaixe, atendimentoOrigemId: Number(req.body?.atendimentoOrigemId) || null, observacao: texto(req.body?.observacao),
      remarcacoes: [], criadoPor: pessoa(req.usuario), criadoEm: agora(),
    };
    col('agenda').push(item).write();
    res.status(201).json(dadosAgenda(item, estado()));
  });
  server.put(/^\/agenda\/(\d+)$/, (req, res) => {
    const ref = col('agenda').find({ id: Number(req.params[0]), clinicaId: req.clinicaId });
    const atual = ref.value();
    if (!atual) return recusar(res, 404, 'Item da agenda não encontrado.');
    if (!temPerfil(req.usuario, ['recepcao', 'admin'])) return recusar(res, 403, 'A agenda é mantida pela recepção.');
    const v = validarAgenda(req, req.body ?? {}, atual);
    if (v.erro) return recusar(res, v.conflito ? 409 : 422, v.erro, v.conflito ? { conflito: true } : { campos: v.campos });
    const remarcou = (v.data !== atual.data || v.hora !== atual.hora) && atual.hora;
    const remarcacoes = remarcou ? [...(atual.remarcacoes ?? []), { data: atual.data, hora: atual.hora, em: agora(), por: pessoa(req.usuario), motivo: texto(req.body?.motivo) || null }] : atual.remarcacoes ?? [];
    const situacao = !v.hora ? 'A agendar' : atual.situacao === 'A agendar' || remarcou || atual.situacao === 'Remarcar' ? 'Agendado' : atual.situacao;
    res.json(dadosAgenda(ref.assign({ data: v.data, hora: v.hora, professorId: v.professorId, duracaoMin: v.duracaoMin, tipo: v.tipo, situacao, encaixe: v.encaixe, observacao: texto(req.body?.observacao ?? atual.observacao), remarcacoes }).write(), estado()));
  });
  server.post(/^\/agenda\/(\d+)\/situacao$/, (req, res) => {
    const ref = col('agenda').find({ id: Number(req.params[0]), clinicaId: req.clinicaId });
    const atual = ref.value();
    if (!atual) return recusar(res, 404, 'Item da agenda não encontrado.');
    if (!temPerfil(req.usuario, ['recepcao', 'admin'])) return recusar(res, 403, 'A agenda é mantida pela recepção.');
    const nova = texto(req.body?.situacao);
    if (!SITUACOES_AGENDA.includes(nova)) return recusar(res, 422, 'Situação inválida.', { campos: ['situacao'] });
    if (nova === 'Cancelado' && !preenchido(req.body?.motivo)) return recusar(res, 422, 'Informe o motivo do cancelamento.', { campos: ['motivo'] });
    if (['Agendado', 'Avisado', 'Confirmado'].includes(nova) && !atual.hora) return recusar(res, 422, 'Defina o horário antes.', { campos: ['hora'] });
    res.json(dadosAgenda(ref.assign({ situacao: nova, motivoCancelamento: nova === 'Cancelado' ? texto(req.body.motivo) : atual.motivoCancelamento ?? null }).write(), estado()));
  });
  server.delete(/^\/agenda\/(\d+)$/, (req, res) => recusar(res, 405, 'Para tirar um horário da agenda, cancele com o motivo.'));

  /** RF-53: três opções para o retorno: data definida, previsão em X dias ou dispensa (só professor/MV, com justificativa). */
  server.post(/^\/atendimentos\/(\d+)\/retorno-programado$/, (req, res) => {
    const ref = col('atendimentos').find({ id: Number(req.params[0]) });
    const a = ref.value();
    if (!a) return recusar(res, 404, 'Atendimento não encontrado.');
    if (!temPerfil(req.usuario, ['recepcao', 'aluno', 'professor', 'rt'])) return recusar(res, 403, 'Sem permissão para programar o retorno.');
    const tipo = texto(req.body?.tipo);
    const prazo = prazoRetorno(a.clinicaId);
    const programado = { tipo, definidoPor: pessoa(req.usuario), em: agora() };
    let retornoPrevisto = null, aviso = null;
    if (tipo === 'data') {
      const data = texto(req.body?.data);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data < a.data) return recusar(res, 422, 'Escolha uma data a partir da data do atendimento.', { campos: ['data'] });
      retornoPrevisto = data; programado.data = data;
    } else if (tipo === 'previsao') {
      const dias = Math.round(Number(req.body?.dias));
      if (!(dias >= 1 && dias <= 365)) return recusar(res, 422, 'Informe a previsão em dias (1 a 365).', { campos: ['dias'] });
      retornoPrevisto = somarDias(a.data, dias); programado.dias = dias;
      if (dias > prazo) aviso = `Passou de ${prazo} dias (prazo de retorno da clínica): o responsável será atendido como nova consulta.`;
    } else if (tipo === 'dispensa') {
      if (!ehVeterinario(req.usuario)) return recusar(res, 403, 'Só professor ou médico-veterinário com CRMV dispensa o retorno.');
      if (!preenchido(req.body?.justificativa)) return recusar(res, 422, 'Escreva a justificativa da dispensa.', { campos: ['justificativa'] });
      programado.justificativa = texto(req.body.justificativa);
    } else return recusar(res, 422, 'Escolha: data definida, previsão em dias ou dispensa do retorno.', { campos: ['tipo'] });

    const abertos = estado().agenda.filter((x) => x.atendimentoOrigemId === a.id && SITUACOES_ABERTAS.includes(x.situacao));
    for (const x of abertos) col('agenda').find({ id: x.id }).assign({ situacao: 'Cancelado', motivoCancelamento: tipo === 'dispensa' ? 'Retorno dispensado' : 'Retorno reprogramado' }).write();
    if (retornoPrevisto) {
      const professorId = a.equipe?.professores?.[0]?.id ?? null;
      let hora = null;
      if (tipo === 'data' && /^([01]\d|2[0-3]):[0-5]\d$/.test(texto(req.body?.hora))) {
        hora = texto(req.body.hora);
        const dur = configAgenda(a.clinicaId).duracaoMin;
        if (conflitoProfessor(estado(), { clinicaId: a.clinicaId, professorId, data: retornoPrevisto, hora, duracaoMin: dur }) && req.body?.encaixe !== true) {
          return recusar(res, 409, 'O professor já tem horário nesse momento. Escolha outro ou marque como encaixe.', { conflito: true });
        }
      }
      col('agenda').push({
        id: proximoId(estado().agenda), clinicaId: a.clinicaId, animalId: a.animalId, professorId, data: retornoPrevisto, hora, duracaoMin: configAgenda(a.clinicaId).duracaoMin, tipo: 'Retorno',
        situacao: hora ? 'Agendado' : 'A agendar', encaixe: !!(hora && req.body?.encaixe), atendimentoOrigemId: a.id, observacao: '', remarcacoes: [], criadoPor: pessoa(req.usuario), criadoEm: agora(),
        previsaoDias: tipo === 'previsao' ? programado.dias : null,
      }).write();
    }
    gravarAnimal(a.animalId, { proximoRetorno: retornoPrevisto });
    const historico = [...(a.historico ?? []), { acao: tipo === 'dispensa' ? 'Retorno dispensado' : 'Retorno programado', dataHora: agora(), usuario: pessoa(req.usuario), detalhe: tipo === 'dispensa' ? programado.justificativa : tipo === 'data' ? `data ${retornoPrevisto}` : `previsão em ${programado.dias} dias` }];
    res.json({ atendimento: ref.assign({ retornoPrevisto, retornoProgramado: programado, historico }).write(), aviso });
  });

  // =====================================================================================================
  // RF-51, RF-52, RF-61, RNF-20: avisos por WhatsApp (provedor simulado + plano B manual)
  // =====================================================================================================
  const provedor = {
    nome: process.env.WHATSAPP_PROVEDOR ?? 'simulado',
    /** Simulado: aceita qualquer telefone brasileiro com DDD; o provedor real (API oficial do WhatsApp) entra aqui. */
    enviar(msg) {
      const num = soDigitos(msg.telefone);
      if (num.length < 10 || num.length > 13) return { ok: false, motivo: 'Telefone inválido ou sem WhatsApp' };
      return { ok: true };
    },
  };
  const preencher = (modelo, dados) => modelo.replace(/\{(\w+)\}/g, (_, k) => dados[k] ?? '');
  const dataBr = (iso) => iso.split('-').reverse().join('/');
  const linkManual = (telefone, textoMsg) => { const n = soDigitos(telefone); return `https://wa.me/${n.length <= 11 ? `55${n}` : n}?text=${encodeURIComponent(textoMsg)}`; };
  const dentroDoHorario = (cfg, d = new Date()) => {
    const [h, mi] = d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).split(':').map(Number);
    const m = (h % 24) * 60 + mi;
    return m >= minutos(cfg.horaInicio) && m <= minutos(cfg.horaFim);
  };

  function montarMensagem(item, modelo) {
    const db = estado();
    const animal = db.animais.find((a) => a.id === item.animalId);
    const resp = principalDe(animal);
    const clinica = clinicaDe(item.clinicaId);
    const textoMsg = preencher(modelo.texto, { responsavel: resp?.nome?.split(' ')[0] ?? '', animal: animal?.nome ?? '', data: dataBr(item.data), hora: item.hora ?? '', clinica: clinica?.nome ?? '' });
    return { animal, resp, clinica, texto: textoMsg };
  }
  function criarMensagem(req, item, modelo, opcoes = {}) {
    const m = montarMensagem(item, modelo);
    if (!m.resp) return { erro: 'O paciente não tem responsável principal.' };
    if (!m.resp.avisosWhatsapp?.aceita && !opcoes.manual) return { erro: `${m.resp.nome} não aceitou receber avisos por WhatsApp. Ligue para ${m.resp.telefone || 'o responsável'} ou peça o aceite no cadastro.` };
    const msg = {
      id: proximoId(estado().mensagens), clinicaId: item.clinicaId, agendaId: item.id, animalId: item.animalId, responsavelId: m.resp.id, telefone: m.resp.telefone, canal: opcoes.manual ? 'whatsapp-manual' : 'whatsapp',
      modeloId: modelo.id, modelo: modelo.nome, texto: m.texto, status: 'Na fila', tentativa: opcoes.tentativa ?? 1, criadaEm: agora(), disparadoPor: req ? pessoa(req.usuario) : { id: null, nome: 'Rotina automática' },
    };
    if (opcoes.manual) Object.assign(msg, { status: 'Enviada', enviadaEm: agora() });
    else if (!dentroDoHorario(configMensagens(item.clinicaId))) msg.motivoFila = `Fora do horário permitido (${configMensagens(item.clinicaId).horaInicio} às ${configMensagens(item.clinicaId).horaFim})`;
    else enviarAgora(msg);
    col('mensagens').push(msg).write();
    if (msg.status === 'Enviada') col('agenda').find({ id: item.id }).assign({ situacao: ['Agendado', 'Remarcar'].includes(item.situacao) ? 'Avisado' : item.situacao }).write();
    return { msg };
  }
  function enviarAgora(msg) {
    const r = provedor.enviar(msg);
    if (r.ok) { msg.status = 'Enviada'; msg.enviadaEm = agora(); delete msg.motivoFila; }
    else { msg.status = 'Falhou'; msg.falha = { motivo: r.motivo, em: agora() }; }
  }
  const modeloPorId = (id, preferido) => { const l = estado().modelosMensagem.filter((m) => m.ativo !== false); return l.find((m) => m.id === Number(id)) ?? l.find((m) => m.id === preferido) ?? l[0]; };

  server.get('/mensagens', (req, res) => {
    const db = estado();
    const falhas = texto(req.query.situacao) === 'falhas';
    const ids = new Set(db.agenda.filter((x) => x.clinicaId === req.clinicaId).map((x) => x.id));
    let lista = db.mensagens.filter((m) => ids.has(m.agendaId) || m.clinicaId === req.clinicaId);
    if (falhas) lista = lista.filter((m) => m.status === 'Falhou' && !m.tratada);
    if (req.query.agendaId) lista = lista.filter((m) => m.agendaId === Number(req.query.agendaId));
    const resp = new Map(db.responsaveis.map((r) => [r.id, r]));
    res.json(lista.sort((a, b) => b.id - a.id).slice(0, 200).map((m) => ({ ...m, responsavel: resp.get(m.responsavelId)?.nome ?? '—', animal: animalDe(m.animalId)?.nome ?? '—' })));
  });

  server.post(/^\/agenda\/(\d+)\/avisar$/, (req, res) => {
    if (!temPerfil(req.usuario, ['recepcao', 'admin'])) return recusar(res, 403, 'O aviso é disparado pela recepção.');
    const item = estado().agenda.find((x) => x.id === Number(req.params[0]) && x.clinicaId === req.clinicaId);
    if (!item) return recusar(res, 404, 'Item da agenda não encontrado.');
    if (!item.hora || !['Agendado', 'Avisado', 'Remarcar'].includes(item.situacao)) return recusar(res, 409, 'O aviso só vale para horário agendado.');
    const modelo = modeloPorId(req.body?.modeloId, 1);
    if (!modelo) return recusar(res, 422, 'Não há modelo de mensagem ativo.');
    const manual = req.body?.manual === true;
    const r = criarMensagem(req, item, modelo, { manual });
    if (r.erro) return recusar(res, 422, r.erro, { semConsentimento: !manual });
    auditar(req, manual ? 'Registrou aviso enviado à mão' : 'Disparou aviso por WhatsApp', { colecao: 'mensagens', registroId: r.msg.id, animalId: item.animalId, mudancas: { modelo: { antes: null, depois: modelo.nome } } });
    res.status(201).json({ ...r.msg, link: linkManual(r.msg.telefone, r.msg.texto) });
  });
  /** Plano B sem contrato com o provedor: devolve a conversa pronta (wa.me) sem registrar nada ainda. */
  server.get(/^\/agenda\/(\d+)\/aviso-pronto$/, (req, res) => {
    const item = estado().agenda.find((x) => x.id === Number(req.params[0]) && x.clinicaId === req.clinicaId);
    if (!item?.hora) return recusar(res, 404, 'Item da agenda sem horário.');
    const modelo = modeloPorId(req.query.modeloId, 1);
    const m = montarMensagem(item, modelo);
    if (!m.resp) return recusar(res, 422, 'O paciente não tem responsável principal.');
    res.json({ texto: m.texto, telefone: m.resp.telefone, link: linkManual(m.resp.telefone, m.texto), aceitaAvisos: !!m.resp.avisosWhatsapp?.aceita });
  });
  server.post(/^\/mensagens\/(\d+)\/tratada$/, (req, res) => {
    const ref = col('mensagens').find({ id: Number(req.params[0]) });
    if (!ref.value()) return recusar(res, 404, 'Mensagem não encontrada.');
    res.json(ref.assign({ tratada: true, tratadaPor: pessoa(req.usuario), tratadaEm: agora() }).write());
  });
  /** Atualização de estado vinda do provedor (em desenvolvimento, a recepção simula). */
  server.post(/^\/mensagens\/(\d+)\/estado$/, (req, res) => {
    const ref = col('mensagens').find({ id: Number(req.params[0]) });
    const m = ref.value();
    if (!m) return recusar(res, 404, 'Mensagem não encontrada.');
    const novo = texto(req.body?.status);
    if (!STATUS_MENSAGEM.includes(novo)) return recusar(res, 422, 'Estado inválido.');
    res.json(ref.assign({ status: novo, ...(novo === 'Falhou' ? { falha: { motivo: texto(req.body?.motivo) || 'Falha informada pelo provedor', em: agora() } } : {}), [`${novo.toLowerCase()}Em`]: agora() }).write());
  });
  /** RF-52: resposta do responsável (confirma, outro horário, cancela ou texto livre). */
  server.post(/^\/mensagens\/(\d+)\/resposta$/, (req, res) => {
    const ref = col('mensagens').find({ id: Number(req.params[0]) });
    const m = ref.value();
    if (!m) return recusar(res, 404, 'Mensagem não encontrada.');
    const tipo = texto(req.body?.tipo);
    if (!['confirma', 'outro-horario', 'cancela', 'texto'].includes(tipo)) return recusar(res, 422, 'Resposta inválida.', { campos: ['tipo'] });
    if (tipo === 'texto' && !preenchido(req.body?.texto)) return recusar(res, 422, 'Escreva a resposta do responsável.', { campos: ['texto'] });
    const resposta = { tipo, texto: texto(req.body?.texto) || null, em: agora(), registradaPor: pessoa(req.usuario), pendente: tipo !== 'confirma' };
    if (tipo === 'outro-horario') {
      const nd = texto(req.body?.novaData);
      if (nd && !/^\d{4}-\d{2}-\d{2}$/.test(nd)) return recusar(res, 422, 'Data sugerida inválida.', { campos: ['novaData'] });
      Object.assign(resposta, { novaData: nd || null, novaHora: texto(req.body?.novaHora) || null });
    }
    ref.assign({ status: 'Respondida', resposta, respondidaEm: agora() }).write();
    // confirmação vale na hora; as demais respostas ficam para a recepção tratar (a nova data só vale depois de aceita)
    if (tipo === 'confirma') col('agenda').find({ id: m.agendaId }).assign({ situacao: 'Confirmado' }).write();
    else col('agenda').find({ id: m.agendaId }).assign({ respostaPendente: { mensagemId: m.id, tipo, texto: resposta.texto, novaData: resposta.novaData ?? null, novaHora: resposta.novaHora ?? null, em: resposta.em } }).write();
    auditar(req, 'Registrou resposta do responsável', { colecao: 'mensagens', registroId: m.id, animalId: m.animalId, mudancas: { resposta: { antes: null, depois: tipo } } });
    res.json(estado().mensagens.find((x) => x.id === m.id));
  });
  server.post(/^\/agenda\/(\d+)\/tratar-resposta$/, (req, res) => {
    const ref = col('agenda').find({ id: Number(req.params[0]), clinicaId: req.clinicaId });
    const item = ref.value();
    if (!item?.respostaPendente) return recusar(res, 404, 'Não há resposta pendente neste horário.');
    if (!temPerfil(req.usuario, ['recepcao', 'admin'])) return recusar(res, 403, 'A recepção trata as respostas.');
    const acao = texto(req.body?.acao), p = item.respostaPendente;
    const msg = col('mensagens').find({ id: p.mensagemId });
    if (acao === 'aceitar' && p.tipo === 'outro-horario') {
      const data = texto(req.body?.data) || p.novaData, hora = texto(req.body?.hora) || p.novaHora;
      if (!data || !hora) return recusar(res, 422, 'Informe a nova data e hora.', { campos: ['data'] });
      const outro = conflitoProfessor(estado(), { clinicaId: item.clinicaId, professorId: item.professorId, data, hora, duracaoMin: item.duracaoMin ?? 30, ignorarId: item.id });
      if (outro && req.body?.encaixe !== true) return recusar(res, 409, 'O professor já tem horário nesse momento. Escolha outro ou marque como encaixe.', { conflito: true });
      const remarcacoes = [...(item.remarcacoes ?? []), { data: item.data, hora: item.hora, em: agora(), por: pessoa(req.usuario), motivo: 'Pedido do responsável' }];
      ref.assign({ data, hora, situacao: 'Agendado', remarcacoes, respostaPendente: null }).write();
    } else if (acao === 'aceitar' && p.tipo === 'cancela') ref.assign({ situacao: 'Cancelado', motivoCancelamento: 'Cancelado pelo responsável', respostaPendente: null }).write();
    else if (acao === 'remarcar') ref.assign({ situacao: 'Remarcar', respostaPendente: null }).write();
    else if (acao === 'descartar' || (acao === 'aceitar' && p.tipo === 'texto')) ref.assign({ respostaPendente: null }).write();
    else return recusar(res, 422, 'Ação inválida.', { campos: ['acao'] });
    msg.assign({ 'resposta.pendente': false }).write();
    if (msg.value()?.resposta) msg.get('resposta').assign({ pendente: false, tratadaPor: pessoa(req.usuario) }).write();
    res.json(dadosAgenda(ref.value(), estado()));
  });

  // modelos de mensagem (RF-61): administrador; só campos conhecidos e nada de dados clínicos
  server.use((req, res, next) => {
    if (!/^\/modelosMensagem(\/\d+)?$/.test(req.path)) return next();
    if (req.method !== 'GET' && !ehAdmin(req)) return recusar(res, 403, 'Só o administrador altera os modelos de mensagem.');
    if (req.method === 'DELETE') return recusar(res, 405, 'Desative o modelo em vez de excluir.');
    if (['POST', 'PUT'].includes(req.method)) {
      const t = texto(req.body?.texto), nome = texto(req.body?.nome);
      if (!nome) return recusar(res, 422, 'Dê um nome ao modelo.', { campos: ['nome'] });
      if (!t) return recusar(res, 422, 'Escreva o texto da mensagem.', { campos: ['texto'] });
      if (t.length > 600) return recusar(res, 422, 'A mensagem passa de 600 caracteres.', { campos: ['texto'] });
      const invalidos = [...t.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).filter((k) => !CAMPOS_MODELO.includes(k));
      if (invalidos.length) return recusar(res, 422, `Campo desconhecido: {${invalidos[0]}}. Use ${CAMPOS_MODELO.map((c) => `{${c}}`).join(', ')}. A mensagem não leva dados clínicos.`, { campos: ['texto'] });
      req.body = { ...req.body, nome, texto: t, ativo: req.body.ativo !== false };
    }
    next();
  });
  server.get('/mensagens-config', (req, res) => res.json({ campos: CAMPOS_MODELO, padrao: PADRAO_MENSAGENS, provedor: provedor.nome, clinicas: estado().clinicas.map((c) => ({ id: c.id, nome: c.nome, mensagens: { ...PADRAO_MENSAGENS, ...c.mensagens }, agenda: { ...PADRAO_AGENDA, ...c.agenda }, retornoDiasMaximo: prazoRetorno(c.id) })) }));
  server.put(/^\/clinicas\/([\w-]+)\/avisos$/, (req, res) => {
    if (!ehAdmin(req)) return recusar(res, 403, 'Só o administrador altera as regras de aviso.');
    const ref = col('clinicas').find({ id: req.params[0] });
    if (!ref.value()) return recusar(res, 404, 'Clínica não encontrada.');
    const c = req.body ?? {};
    const ant = Number(c.antecedenciaDias), tent = Number(c.tentativas), dur = Number(c.duracaoMin), prazo = Number(c.retornoDiasMaximo);
    if (!(ant >= 0 && ant <= 30)) return recusar(res, 422, 'Antecedência de 0 a 30 dias.', { campos: ['antecedenciaDias'] });
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(texto(c.horaInicio)) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(texto(c.horaFim)) || minutos(c.horaInicio) >= minutos(c.horaFim)) return recusar(res, 422, 'Horário permitido inválido (início antes do fim).', { campos: ['horaInicio'] });
    if (!(tent >= 0 && tent <= 3)) return recusar(res, 422, 'Novas tentativas de 0 a 3.', { campos: ['tentativas'] });
    if (!(dur >= 10 && dur <= 240)) return recusar(res, 422, 'Duração da consulta de 10 a 240 minutos.', { campos: ['duracaoMin'] });
    if (!(prazo >= 1 && prazo <= 365)) return recusar(res, 422, 'Prazo de retorno de 1 a 365 dias.', { campos: ['retornoDiasMaximo'] });
    res.json(ref.assign({
      retornoDiasMaximo: prazo, agenda: { duracaoMin: dur },
      mensagens: { antecedenciaDias: ant, horaInicio: c.horaInicio, horaFim: c.horaFim, tentativas: tent, intervaloRetentativaMin: Number(c.intervaloRetentativaMin) || 60, automatico: c.automatico !== false },
    }).write());
  });

  /** Rotina (a cada minuto): envia mensagens da fila no horário permitido, dispara avisos que venceram e refaz tentativas. */
  function rotinaAvisos() {
    const db = estado();
    const agoraD = new Date();
    for (const msg of db.mensagens.filter((m) => m.status === 'Na fila')) {
      if (dentroDoHorario(configMensagens(msg.clinicaId), agoraD)) { const ref = col('mensagens').find({ id: msg.id }); const c = { ...ref.value() }; enviarAgora(c); delete c.motivoFila; ref.assign(c).write(); if (c.status === 'Enviada') col('agenda').find({ id: msg.agendaId }).assign({ situacao: 'Avisado' }).write(); }
    }
    for (const item of db.agenda.filter((x) => x.situacao === 'Agendado' && x.hora)) {
      const cfg = configMensagens(item.clinicaId);
      if (!cfg.automatico || db.mensagens.some((m) => m.agendaId === item.id)) continue;
      const limite = somarDias(item.data, -cfg.antecedenciaDias);
      if (hojeIso() < limite || hojeIso() > item.data) continue;
      const modelo = modeloPorId(null, 1);
      if (modelo) criarMensagem(null, item, modelo);
    }
    for (const msg of db.mensagens.filter((m) => m.status === 'Falhou' && !m.tratada && !m.retentada)) {
      const cfg = configMensagens(msg.clinicaId);
      const item = db.agenda.find((x) => x.id === msg.agendaId);
      if (!item || msg.tentativa > cfg.tentativas || Date.now() - Date.parse(msg.falha?.em ?? msg.criadaEm) < cfg.intervaloRetentativaMin * 60_000) continue;
      col('mensagens').find({ id: msg.id }).assign({ retentada: true }).write();
      criarMensagem(null, item, modeloPorId(null, 2), { tentativa: msg.tentativa + 1 });
    }
  }
  const timer = setInterval(() => { try { rotinaAvisos(); } catch (e) { console.error('[avisos]', e.message); } }, 60_000);
  timer.unref();

  // =====================================================================================================
  // RF-39, RNF-12: exportação anonimizada para pesquisa
  // =====================================================================================================
  const salgo = SEGREDO_VERIFICACAO;
  const codigoAnonimo = (animalId) => `P${crypto.createHmac('sha256', salgo).update(`animal:${animalId}`).digest('hex').slice(0, 10).toUpperCase()}`;
  const DICIONARIO = [
    ['codigoPaciente', 'texto', 'Código anônimo do animal (não permite chegar ao cadastro sem a chave do sistema)'],
    ['codigoAtendimento', 'texto', 'Código anônimo do atendimento'], ['clinica', 'texto', 'Sigla da clínica'], ['dataAtendimento', 'data', 'Data do atendimento (AAAA-MM-DD)'],
    ['tipoAtendimento', 'texto', 'Primeira consulta, retorno ou nova consulta'], ['especie', 'texto', 'Espécie'], ['raca', 'texto', 'Raça'], ['sexo', 'texto', 'M ou F'],
    ['castrado', 'sim/não', 'Castrado'], ['idadeMeses', 'inteiro', 'Idade em meses na data do atendimento'], ['municipioResponsavel', 'texto', 'Município (o endereço, o telefone, o nome e o CPF são removidos)'],
    ['pesoKg', 'número', 'Peso do atendimento'], ['escoreCorporal', 'inteiro 1-9', 'ECC'], ['estadoNutricional', 'texto', 'Estado nutricional'],
    ['fc', 'número', 'Frequência cardíaca (bpm)'], ['fr', 'número', 'Frequência respiratória (mpm)'], ['temperatura', 'número', 'Temperatura (°C)'], ['tpc', 'número', 'TPC (s)'],
    ['naoAvaliados', 'texto', 'Itens que não foram possíveis de avaliar, com o motivo'], ['diagnostico', 'texto', 'Diagnóstico principal ou suspeita'], ['prognostico', 'texto', 'Prognóstico'],
    ['adesao', 'texto', 'Adesão ao tratamento (retornos)'], ['desfecho', 'texto', 'Desfecho do caso'],
  ];
  const paraCsv = (linhas, cabecalho) => {
    const esc = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return `\uFEFF${[cabecalho.join(';'), ...linhas.map((l) => cabecalho.map((c) => esc(l[c])).join(';'))].join('\r\n')}\r\n`;
  };
  function baseAnonimizada(req) {
    const db = estado();
    const de = texto(req.query.de), ate = texto(req.query.ate), clinicaId = texto(req.query.clinicaId);
    const animais = new Map(db.animais.map((a) => [a.id, a]));
    const resps = new Map(db.responsaveis.map((r) => [r.id, r]));
    const meses = (nasc, ref) => { if (!nasc) return ''; const n = new Date(`${nasc}T00:00:00Z`), r = new Date(`${ref}T00:00:00Z`); return Math.max(0, (r.getUTCFullYear() - n.getUTCFullYear()) * 12 + r.getUTCMonth() - n.getUTCMonth() - (r.getUTCDate() < n.getUTCDate() ? 1 : 0)); };
    const cabecalho = DICIONARIO.map((d) => d[0]);
    const linhas = db.atendimentos.filter((a) => a.status === 'Validado' && (!clinicaId || a.clinicaId === clinicaId) && (!de || a.data >= de) && (!ate || a.data <= ate)).flatMap((a) => {
      const an = animais.get(a.animalId);
      // só entram casos com TCLE e autorização de pesquisa (RF-30)
      if (!an?.consentimento?.tcle || !an.consentimento.pesquisa) return [];
      const sv = a.sinaisVitais ?? {}, ef = a.exameFisico ?? {};
      const naoAv = [
        ...Object.entries(sv.naoAvaliado ?? {}).map(([k, v]) => `sinal ${k}: ${v.motivo}`),
        ...Object.entries(ef.naoAvaliado ?? {}).map(([k, v]) => `parâmetro ${k}: ${v.motivo}`),
        ...Object.entries(ef.sistemas ?? {}).filter(([, v]) => v.situacao === 'Não avaliado').map(([k, v]) => `sistema ${k}: ${v.motivo}`),
      ].join(' | ');
      return [{
        codigoPaciente: codigoAnonimo(a.animalId), codigoAtendimento: `A${crypto.createHmac('sha256', salgo).update(`at:${a.id}`).digest('hex').slice(0, 10).toUpperCase()}`,
        clinica: db.clinicas.find((c) => c.id === a.clinicaId)?.sigla ?? a.clinicaId, dataAtendimento: a.data, tipoAtendimento: a.tipo, especie: an.especieDescricao || an.especie, raca: an.raca || 'SRD',
        sexo: an.sexo, castrado: an.castrado === undefined ? '' : an.castrado ? 'sim' : 'não', idadeMeses: meses(an.nascimento, a.data), municipioResponsavel: resps.get(an.responsavelId)?.municipio ?? '',
        pesoKg: a.pesoKg ?? '', escoreCorporal: a.escoreCorporal ?? '', estadoNutricional: ef.parametros?.estadoNutricional ?? '', fc: sv.fc ?? '', fr: sv.fr ?? '', temperatura: sv.temp ?? '', tpc: sv.tpc ?? '',
        naoAvaliados: naoAv, diagnostico: a.diagnosticoPrincipal?.nome || a.diagnosticoPrincipal?.suspeita || '', prognostico: a.diagnosticoPrincipal?.prognostico ?? '', adesao: a.retorno?.adesao ?? '', desfecho: a.retorno?.desfecho ?? '',
      }];
    });
    return { cabecalho, linhas };
  }
  server.get('/exportacao/dicionario', (req, res) => res.json(DICIONARIO.map(([campo, tipo, descricao]) => ({ campo, tipo, descricao }))));
  server.get('/exportacao/pesquisa', (req, res) => {
    if (!temPerfil(req.usuario, ['pesquisador', 'coord', 'rt', 'admin'])) return recusar(res, 403, 'A exportação é aberta para pesquisador, coordenação, responsável técnico e administrador.');
    const { cabecalho, linhas } = baseAnonimizada(req);
    const formato = texto(req.query.formato) || 'json';
    auditar(req, 'Exportou base anonimizada', { colecao: 'exportacao', mudancas: { exportacao: { antes: null, depois: `${linhas.length} atendimento(s), formato ${formato}` } } });
    if (formato === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="base-anonimizada.csv"');
      return res.send(paraCsv(linhas, cabecalho));
    }
    if (formato === 'dicionario') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="dicionario-de-dados.csv"');
      return res.send(paraCsv(DICIONARIO.map(([campo, tipo, descricao]) => ({ campo, tipo, descricao })), ['campo', 'tipo', 'descricao']));
    }
    res.json({ geradoEm: agora(), total: linhas.length, dicionario: DICIONARIO.map(([campo, tipo, descricao]) => ({ campo, tipo, descricao })), itens: linhas });
  });

  // =====================================================================================================
  // RNF-18: atualização do catálogo de medicamentos (CSV), sem sobrescrever o que a clínica ajustou
  // =====================================================================================================
  function atualizarCatalogo(csv, origem, req) {
    const linhas = String(csv ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
    if (linhas.length < 2) return { erro: 'O arquivo precisa do cabeçalho e de ao menos uma linha.' };
    const sep = linhas[0].includes(';') ? ';' : ',';
    const cab = linhas[0].split(sep).map((c) => semAcentoTrim(c).replace(/\s+/g, ''));
    const idx = (n) => cab.indexOf(n);
    if (idx('registro') < 0 || idx('nomecomercial') < 0) return { erro: 'O CSV precisa das colunas "registro" e "nomeComercial" (além de principioAtivo, apresentacao, concentracao, unidadeConcentracao e controleEspecial, se houver).' };
    const lista = col('medicamentos');
    const resumo = { criados: 0, atualizados: 0, semMudanca: 0, ignorados: 0, protegidos: CAMPOS_PROTEGIDOS_CATALOGO };
    for (const l of linhas.slice(1)) {
      const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
      const get = (n) => (idx(n) >= 0 ? c[idx(n)] : undefined);
      const registro = get('registro'), nome = get('nomecomercial');
      if (!registro || !nome) { resumo.ignorados++; continue; }
      const dados = { nomeComercial: nome, principioAtivo: get('principioativo'), apresentacao: get('apresentacao'), classeTerapeutica: get('classeterapeutica'), unidadeConcentracao: get('unidadeconcentracao') };
      const conc = Number(String(get('concentracao') ?? '').replace(',', '.'));
      if (conc > 0) dados.concentracao = conc;
      for (const k of Object.keys(dados)) if (dados[k] === undefined || dados[k] === '') delete dados[k];
      const ref = lista.find({ registro });
      const atual = ref.value();
      if (!atual) {
        lista.push({ id: proximoId(estado().medicamentos), registro, ativo: true, controleEspecial: /^(sim|s|1|true)$/i.test(get('controleespecial') ?? ''), concentracao: 0, unidadeConcentracao: '', apresentacao: '', classeTerapeutica: '', principioAtivo: '', ...dados, origem }).write();
        resumo.criados++;
      } else {
        const mudou = Object.entries(dados).some(([k, v]) => atual[k] !== v);
        if (mudou) { ref.assign(dados).write(); resumo.atualizados++; } else resumo.semMudanca++;
      }
    }
    const reg = { id: proximoId(estado().catalogoAtualizacoes), em: agora(), origem, por: req ? pessoa(req.usuario) : { id: null, nome: 'Rotina automática' }, ...resumo };
    col('catalogoAtualizacoes').push(reg).write();
    return { resumo: reg };
  }
  server.post('/catalogo/atualizar', (req, res) => {
    if (!ehAdmin(req)) return recusar(res, 403, 'Só o administrador atualiza o catálogo.');
    const r = atualizarCatalogo(req.body?.csv, texto(req.body?.origem) || 'Arquivo CSV enviado', req);
    if (r.erro) return recusar(res, 422, r.erro, { campos: ['csv'] });
    res.status(201).json(r.resumo);
  });
  server.get('/catalogo/atualizacoes', (req, res) => {
    if (!ehAdmin(req)) return recusar(res, 403, 'Só o administrador consulta o registro de atualizações.');
    res.json(estado().catalogoAtualizacoes.slice().reverse().slice(0, 50));
  });
  server.all(/^\/(catalogoAtualizacoes|prescricaoEventos|mensagens|agenda)(\/.*)?$/, (req, res, next) => {
    // coleções que só mudam pelas rotas acima (nunca pela API genérica)
    if (req.method === 'GET' && /^\/(catalogoAtualizacoes|prescricaoEventos)/.test(req.path)) return next();
    if (req.method === 'GET' && !req.path.match(/^\/(mensagens|agenda)\/\d+$/)) return next();
    return recusar(res, 405, 'Use as ações específicas desta área.');
  });

  return { auditar }; // usado pelo login (server.js) para registrar o bloqueio
}

module.exports = { semear, registrar };
