// RNF-04: quem pode ler e alterar cada recurso da API. O menu e os guards do front só escondem as telas; a regra vale aqui.
//   - aluno: os próprios atendimentos e, só para leitura, o histórico dos animais que atende;
//   - professor, RT e recepção: os atendimentos da clínica ativa;
//   - coordenação e pesquisador: indicadores e base anonimizada, sem prontuário nem dados do responsável;
//   - gravação: só nas coleções listadas em ESCRITA (o que não está lá não é alterado pela API).
// Roda logo após `clinica-ativa.js`: `req.usuario.perfis` já traz só os perfis da clínica ativa. As regras próprias de cada
// ação (CRMV, situação do atendimento etc.) continuam nos módulos dela.
const { semAcentoTrim } = require('./texto');

const PRONTUARIO = ['recepcao', 'aluno', 'professor', 'rt', 'admin'];
const AGENDA = ['recepcao', 'professor', 'rt', 'admin'];
const TODOS = ['recepcao', 'aluno', 'professor', 'coord', 'pesquisador', 'rt', 'admin'];

/** Leitura restrita: recurso (primeiro trecho do endereço) → perfis. Fora daqui, qualquer usuário logado lê. */
const LEITURA = {
  responsaveis: PRONTUARIO, animais: PRONTUARIO, pacientes: PRONTUARIO, atendimentos: PRONTUARIO, prescricoes: PRONTUARIO,
  exames: PRONTUARIO, vacinas: PRONTUARIO, pesagens: PRONTUARIO, receituarios: PRONTUARIO,
  agenda: AGENDA, mensagens: AGENDA, 'retornos-previstos': AGENDA,
  prescricaoEventos: ['admin'], catalogoAtualizacoes: ['admin'], solicitacoesUnificacao: ['admin'],
};
const ESCRITA = {
  'minha-conta': TODOS, notificacoes: TODOS, arquivos: TODOS,
  responsaveis: PRONTUARIO, animais: PRONTUARIO, vacinas: PRONTUARIO, exames: PRONTUARIO, solicitacoesUnificacao: PRONTUARIO,
  atendimentos: PRONTUARIO, pesagens: ['recepcao', 'aluno', 'professor', 'rt'], prescricoes: ['aluno', 'professor', 'rt'],
  agenda: ['recepcao', 'admin'], mensagens: ['recepcao', 'admin'], modelosMensagem: ['admin'],
  usuarios: ['admin'], clinicas: ['admin'], medicamentos: ['admin'], catalogo: ['admin'],
  especies: ['admin'], racas: ['admin'], pelagens: ['admin'], diagnosticos: ['admin'], faixasReferencia: ['admin'],
  examesCatalogo: ['admin', 'professor', 'rt'], responsaveisTecnicos: ['rt', 'admin', 'coord'],
};
/** Coleções do json-server que não têm leitura direta (o sistema usa rotas próprias). */
const SEM_LEITURA_DIRETA = ['/db', '/notificacoes'];
const NENHUM = '-1'; // filtro que não encontra nada

function registrar(server, router, { usuarios }) {
  const estado = () => router.db.getState();
  const recusar = (res, status, message) => res.status(status).json({ message });
  const tem = (u, perfis) => u.perfis.some((p) => perfis.includes(p.perfil));
  const soAluno = (u) => u.perfis.every((p) => p.perfil === 'aluno');
  /** Atendimentos antigos guardam só o nome do aluno. */
  const participa = (u, a) => (a?.equipe?.alunos ?? []).some((x) => (x.id ? x.id === u.id : semAcentoTrim(x.nome) === semAcentoTrim(u.nome)));
  const animaisDoAluno = (u) => new Set(estado().atendimentos.filter((a) => participa(u, a)).map((a) => a.animalId));
  const atendimento = (id) => estado().atendimentos.find((a) => a.id === Number(id));

  // ---- 1. perfil: quem lê e quem altera cada recurso ----
  server.use((req, res, next) => {
    if (!req.usuario) return next();
    const recurso = req.path.split('/')[1];
    if (['GET', 'HEAD'].includes(req.method)) {
      if (SEM_LEITURA_DIRETA.includes(req.path.replace(/\/+$/, ''))) return recusar(res, 404, 'Recurso não encontrado.');
      if (LEITURA[recurso] && !tem(req.usuario, LEITURA[recurso])) return recusar(res, 403, 'Seu perfil não tem acesso a estes dados.');
      return next();
    }
    if (!ESCRITA[recurso]) return recusar(res, 403, 'Estes dados não são alterados por aqui.');
    if (!tem(req.usuario, ESCRITA[recurso])) return recusar(res, 403, 'Seu perfil não pode fazer esta alteração.');
    next();
  });

  // ---- 2. clínica: filtros só das clínicas em que o usuário atua; atendimento só o da clínica ativa ----
  server.use((req, res, next) => {
    if (!req.usuario) return next();
    if (req.path === '/casos-relato' && !req.query.clinicaId && tem(req.usuario, ['professor', 'rt'])) req.query.clinicaId = req.clinicaId;
    const real = usuarios.find((u) => u.id === req.usuario.id);
    const pedidas = [].concat(req.query.clinicaId ?? []).filter(Boolean);
    if (!tem(req.usuario, ['admin']) && pedidas.some((c) => !real?.perfis.some((p) => p.clinicaId === c))) return recusar(res, 403, 'Você não atua nesta clínica.');

    const m = req.path.match(/^\/atendimentos\/(?:numero\/([A-Za-z0-9-]+)|(\d+))(?:\/|$)/);
    const a = m && (m[1] ? estado().atendimentos.find((x) => x.numero === m[1]) : atendimento(m[2]));
    if (a && a.clinicaId !== req.clinicaId) return recusar(res, 403, 'Este atendimento é de outra clínica. Troque de clínica na barra superior para abri-lo.');
    req.atendimentoAlvo = a || null;
    next();
  });

  // ---- 3. aluno: altera só os próprios atendimentos; lê também o histórico dos animais que atende ----
  server.use((req, res, next) => {
    const u = req.usuario;
    if (!u || !soAluno(u)) return next();
    const leitura = ['GET', 'HEAD'].includes(req.method);
    const [, recurso, idTexto, extra] = req.path.split('/');
    const meusAnimais = animaisDoAluno(u);
    const negar = () => recusar(res, 403, 'Você só tem acesso aos atendimentos em que está na equipe.');

    if (req.atendimentoAlvo) {
      const a = req.atendimentoAlvo;
      return participa(u, a) || (leitura && meusAnimais.has(a.animalId)) ? next() : negar();
    }
    if (leitura) {
      if (recurso === 'atendimentos' && !idTexto) {
        const ids = estado().atendimentos.filter((a) => participa(u, a) || (req.query.animalId && meusAnimais.has(a.animalId))).map((a) => String(a.id));
        const pedidos = [].concat(req.query.id ?? []);
        const permitidos = pedidos.length ? ids.filter((i) => pedidos.includes(i)) : ids;
        req.query.id = permitidos.length ? permitidos : [NENHUM];
      }
      if (recurso === 'atendimentos' && idTexto === 'quadro') req.query.aluno = u.nome;
      if (['prescricoes', 'exames', 'pesagens', 'vacinas'].includes(recurso)) {
        if (idTexto) { const r = estado()[recurso].find((x) => x.id === Number(idTexto)); return !r || meusAnimais.has(r.animalId) ? next() : negar(); }
        const pedidos = [].concat(req.query.animalId ?? [...meusAnimais]).map(String).filter((i) => meusAnimais.has(Number(i)));
        req.query.animalId = pedidos.length ? pedidos : [NENHUM];
      }
      if (recurso === 'receituarios' && idTexto) {
        const r = estado().receituarios.find((x) => x.id === Number(idTexto));
        if (r && !meusAnimais.has(atendimento(r.atendimentoId)?.animalId)) return negar();
      }
      if (recurso === 'animais' && extra === 'sinais-vitais' && !meusAnimais.has(Number(idTexto))) return res.json({ atendimento: null, itens: [] });
      return next();
    }

    const b = req.body ?? {};
    if (recurso === 'atendimentos') {
      const naEquipe = (b.equipe?.alunos ?? []).some((x) => Number(x?.id ?? x) === u.id);
      return naEquipe ? next() : res.status(422).json({ message: 'Inclua você mesmo como aluno do atendimento.', campos: ['equipe'] });
    }
    if (['pesagens', 'prescricoes', 'exames'].includes(recurso)) {
      const atual = idTexto ? estado()[recurso].find((x) => x.id === Number(idTexto)) : null;
      // o registro que já existe manda; o corpo só vale na criação e não pode levar o registro a outro atendimento
      for (const id of [atual?.atendimentoId, b.atendimentoId]) if (id && atendimento(id) && !participa(u, atendimento(id))) return negar();
      const animalId = atual?.animalId ?? (b.atendimentoId ? null : b.animalId);
      if (animalId && !meusAnimais.has(Number(animalId))) return negar();
    }
    next();
  });
}

module.exports = { registrar, PRONTUARIO };
