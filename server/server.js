// API mock: json-server 0.17 + autenticação (token assinado com HMAC, sessão deslizante, bloqueio por tentativas,
// recuperação de senha) + gestão de usuários (server/usuarios.js) + regras de negócio (server/regras.js) + buscas.
// Atendimento clínico: server/atendimentos.js · catálogos, listas e clínicas: server/catalogos.js.
// Fotos, logomarca e resultados de exames: server/arquivos.js · relatórios e indicadores (RF-32 a RF-38): server/relatorios.js.
// Usuários e senhas: server/users.json (migrado automaticamente para o modelo v1.1: perfil por clínica, CRMV, desativação).
// Textos e limites de segurança: db.json > config. (Mock de desenvolvimento: NÃO é segurança de produção.)
const jsonServer = require('json-server');
const express = require('express'); // dependência do json-server
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const pacientes = require('./pacientes');
const clinicaAtiva = require('./clinica-ativa');
const permissoes = require('./permissoes');
const regras = require('./regras');
const sinais = require('./sinais');
const gestaoUsuarios = require('./usuarios');
const catalogos = require('./catalogos');
const atendimentos = require('./atendimentos');
const arquivos = require('./arquivos');
const relatorios = require('./relatorios');
const requisitos = require('./requisitos');

const ARQUIVO_USUARIOS = path.join(__dirname, 'users.json');
const usuarios = JSON.parse(fs.readFileSync(ARQUIVO_USUARIOS, 'utf8'));
const salvarUsuarios = () => fs.writeFileSync(ARQUIVO_USUARIOS, JSON.stringify(usuarios, null, 2) + '\n');

/** Converte o formato antigo (perfil + lista de clínicas) para o do modelo v1.1 (perfil por clínica, desativação). */
function migrarUsuarios() {
  let mudou = false;
  for (const u of usuarios) {
    if (!u.perfis) {
      u.perfis = (u.clinicas ?? []).map((clinicaId) => ({ clinicaId, perfil: u.perfil }));
      delete u.clinicas; delete u.perfil; mudou = true;
    }
    if (u.login === undefined) { u.login = u.usuario; delete u.usuario; mudou = true; }
    if (u.ativo === undefined) { Object.assign(u, { ativo: true, desativadoEm: null, motivoDesativacao: null }); mudou = true; }
    if (u.cpf === undefined) { u.cpf = ''; mudou = true; }
    if (u.vinculoAluno === undefined) { u.vinculoAluno = u.perfis.some((p) => p.perfil === 'aluno') ? { turmaId: 1, semestreCurso: 7 } : null; mudou = true; }
  }
  if (mudou) salvarUsuarios();
}
migrarUsuarios();

const PORTA = Number(process.env.PORT ?? 3000);
const SEGREDO = process.env.TOKEN_SECRET ?? 'segredo-somente-para-desenvolvimento';

const ARQUIVO_DB = path.join(__dirname, 'db.json');

/**
 * Dados de apoio da gestão de usuários (turmas, perfis, situações do CRMV), criados na primeira execução.
 * Não sobrescreve o que já existe. Roda ANTES de criar o router, porque o json-server só cria rotas das coleções existentes.
 */
function semearApoio() {
  const db = JSON.parse(fs.readFileSync(ARQUIVO_DB, 'utf8'));
  let mudou = false;
  if (!db.turmas) {
    db.turmas = [
      { id: 1, clinicaId: 'lda', codigo: 'VET-7A', periodoLetivo: '2027.1' },
      { id: 2, clinicaId: 'lda', codigo: 'VET-9A', periodoLetivo: '2027.1' },
      { id: 3, clinicaId: 'cbe', codigo: 'VET-5B', periodoLetivo: '2027.1' },
    ];
    mudou = true;
  }
  db.dominios ??= {};
  if (!db.dominios.perfis) {
    db.dominios.perfis = [
      { valor: 'recepcao', rotulo: 'Recepção' }, { valor: 'aluno', rotulo: 'Aluno' }, { valor: 'professor', rotulo: 'Professor' },
      { valor: 'coord', rotulo: 'Coordenação' }, { valor: 'pesquisador', rotulo: 'Pesquisador' },
      { valor: 'rt', rotulo: 'Responsável técnico' }, { valor: 'admin', rotulo: 'Administrador' },
    ];
    mudou = true;
  }
  if (!db.solicitacoesUnificacao) { db.solicitacoesUnificacao = []; mudou = true; }
  if (!db.dominios.situacoesCrmv) { db.dominios.situacoesCrmv = ['ATIVO', 'SUSPENSO', 'CANCELADO']; mudou = true; }
  // RF-04 a RF-28 (atendimento clínico), RF-17 (medicamentos), RF-41 (clínicas) e RF-42 (listas e faixas)
  if (catalogos.semear(db)) mudou = true;
  if (atendimentos.semear(db)) mudou = true;
  if (arquivos.semear(db)) mudou = true;
  if (requisitos.semear(db)) mudou = true;
  if (mudou) fs.writeFileSync(ARQUIVO_DB, JSON.stringify(db, null, 1) + '\n');
}
semearApoio();

const server = jsonServer.create();
// Exclusão em cascata automática do json-server DESLIGADA: ao apagar um registro, ele procurava em todo o banco campos
// terminados em "Id" e (1) quebrava com erro 500 quando o campo valia null (ex.: racaId de animal sem raça, medicamentoId
// de prescrição digitada) e (2) podia apagar sem aviso registros que apontam para o excluído. As regras de exclusão
// ficam explícitas em regras.js e atendimentos.js. (O front não usa _embed/_expand nem rotas aninhadas.)
const router = jsonServer.router(ARQUIVO_DB, { foreignKeySuffix: '__semCascata' });

const config = () => router.db.getState().config ?? {};
const seguranca = () => ({ sessaoMinutos: 30, maxTentativas: 5, bloqueioMinutos: 15, senhaMinima: 6, recuperacaoMinutos: 30, ...config().seguranca });
const emDesenvolvimento = () => config().ambiente === 'desenvolvimento';

// ---- tokens (sessão e redefinição de senha) ----
const assinatura = (corpo) => crypto.createHmac('sha256', SEGREDO).update(corpo).digest('base64url');
const impressaoDaSenha = (u) => crypto.createHash('sha256').update(`${u.id}:${u.senha}`).digest('hex').slice(0, 12);

function gerarToken(tipo, sub, minutos, extra = {}) {
  const corpo = Buffer.from(JSON.stringify({ tipo, sub, exp: Date.now() + minutos * 60_000, ...extra })).toString('base64url');
  return `${corpo}.${assinatura(corpo)}`;
}

function lerToken(token, tipo) {
  const [corpo, sig] = (token ?? '').split('.');
  if (!corpo || !sig) return null;
  const esperado = Buffer.from(assinatura(corpo));
  const recebido = Buffer.from(sig);
  if (esperado.length !== recebido.length || !crypto.timingSafeEqual(esperado, recebido)) return null;
  try {
    const p = JSON.parse(Buffer.from(corpo, 'base64url').toString());
    return p.tipo === tipo && p.exp > Date.now() ? p : null;
  } catch { return null; }
}

const achar = (texto) => {
  const chave = String(texto ?? '').trim().toLowerCase();
  return usuarios.find((x) => [x.login, x.email].some((v) => v.toLowerCase() === chave));
};

// ---- bloqueio por tentativas ----
const falhas = new Map(); // usuário -> { n, ate }

server.use(jsonServer.defaults({ logger: true }));
// envio de arquivo: corpo binário (antes do parser JSON, que tem limite menor e não lê binário)
server.use('/arquivos', express.raw({ type: () => true, limit: arquivos.LIMITE_UPLOAD }));
server.use(jsonServer.bodyParser);

// O json-server redefine Access-Control-Expose-Headers em listas paginadas; aqui os cabeçalhos próprios são preservados.
server.use((req, res, next) => {
  const original = res.setHeader.bind(res);
  res.setHeader = (nome, valor) => {
    if (String(nome).toLowerCase() === 'access-control-expose-headers') {
      valor = [...new Set([...String(valor).split(','), 'X-Total-Count', 'X-Token-Renovado'].map((h) => h.trim()).filter(Boolean))].join(', ');
    }
    return original(nome, valor);
  };
  next();
});

// ---------- público ----------
server.get('/auth/config', (req, res) => {
  const { produto, sso } = config();
  // sem endereço configurado, o botão de login institucional não aparece
  res.json({ produto, sso: { ...sso, habilitado: !!(sso?.habilitado && sso.url) }, seguranca: seguranca() });
});

server.post('/auth/login', (req, res) => {
  const { usuario, senha } = req.body ?? {};
  const chave = String(usuario ?? '').trim().toLowerCase();
  const { maxTentativas, bloqueioMinutos, sessaoMinutos } = seguranca();

  const f = falhas.get(chave);
  if (f?.ate && f.ate > Date.now()) {
    return res.status(423).json({ message: 'Acesso bloqueado temporariamente.', bloqueadoAteMin: Math.ceil((f.ate - Date.now()) / 60_000) });
  }

  // usuário inativo recebe a mesma resposta de credencial inválida (não revela se o usuário existe)
  const u = achar(usuario);
  if (!u || u.ativo === false || u.senha !== senha) {
    const n = (f?.n ?? 0) + 1;
    if (n >= maxTentativas) {
      falhas.set(chave, { n: 0, ate: Date.now() + bloqueioMinutos * 60_000 });
      return res.status(423).json({ message: 'Acesso bloqueado temporariamente.', bloqueadoAteMin: bloqueioMinutos });
    }
    falhas.set(chave, { n });
    return res.status(401).json({ message: 'Usuário ou senha incorretos.', tentativasRestantes: maxTentativas - n });
  }

  falhas.delete(chave);
  const todas = router.db.getState().clinicas ?? [];
  // perfil por clínica: cada clínica vem com o perfil do usuário nela
  const clinicas = todas
    .map((c) => ({ c, p: u.perfis.find((x) => x.clinicaId === c.id) }))
    .filter(({ p }) => p)
    .map(({ c, p }) => ({ ...c, perfil: p.perfil }));
  res.json({
    token: gerarToken('sessao', u.id, sessaoMinutos),
    usuario: { id: u.id, nome: u.nome, email: u.email, perfil: clinicas[0]?.perfil ?? u.perfis[0]?.perfil, fotoId: u.fotoId ?? null },
    clinicas,
  });
});

// Recuperação de senha: resposta sempre igual (não revela se o usuário existe). Em desenvolvimento devolve o link,
// porque não há envio real de e-mail.
server.post('/auth/recuperar-senha', (req, res) => {
  const u = achar(req.body?.usuario);
  const resposta = { message: 'Se o usuário existir, enviamos as instruções para o e-mail cadastrado.' };
  if (u && u.ativo !== false) {
    const token = gerarToken('reset', u.id, seguranca().recuperacaoMinutos, { v: impressaoDaSenha(u) });
    const link = `/redefinir-senha?token=${token}`;
    console.log(`[recuperar-senha] ${u.login}: ${link}`);
    if (emDesenvolvimento()) resposta.linkDev = link;
  }
  res.status(202).json(resposta);
});

server.post('/auth/redefinir-senha', (req, res) => {
  const { token, novaSenha } = req.body ?? {};
  const p = lerToken(token, 'reset');
  const u = p && usuarios.find((x) => x.id === p.sub);
  if (!u || u.ativo === false || p.v !== impressaoDaSenha(u)) return res.status(400).json({ message: 'Link inválido, expirado ou já utilizado. Peça um novo.' });

  const { senhaMinima } = seguranca();
  if (typeof novaSenha !== 'string' || novaSenha.length < senhaMinima) {
    return res.status(422).json({ message: `A nova senha deve ter ao menos ${senhaMinima} caracteres.` });
  }
  if (novaSenha === u.senha) return res.status(422).json({ message: 'A nova senha deve ser diferente da atual.' });

  u.senha = novaSenha;
  salvarUsuarios();
  falhas.delete(u.login.toLowerCase());
  falhas.delete(u.email.toLowerCase());
  res.json({ message: 'Senha redefinida. Entre com a nova senha.' });
});

// ---------- protegido: sessão válida e usuário ativo; cada uso renova o prazo (expira após N min sem uso) ----------
server.use((req, res, next) => {
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const p = lerToken(token, 'sessao');
  const u = p && usuarios.find((x) => x.id === p.sub);
  if (!u || u.ativo === false) return res.status(401).json({ message: 'Sessão expirada ou inválida.' });
  req.usuario = u;
  res.setHeader('X-Token-Renovado', gerarToken('sessao', p.sub, seguranca().sessaoMinutos));
  next();
});

clinicaAtiva.registrar(server, router); // logo após a sessão: define a clínica ativa e o perfil nela
permissoes.registrar(server, router, { usuarios }); // RNF-04: quem lê e altera cada recurso (antes de todas as rotas)
requisitos.registrar(server, router, { usuarios }); // auditoria, agenda, avisos, exames solicitados, responsáveis do animal, TCLE, exportação
arquivos.registrar(server, router);
pacientes.registrar(server, router);
sinais.registrar(server, router);
gestaoUsuarios.registrar(server, router, { usuarios, salvar: salvarUsuarios, senhaMinima: () => seguranca().senhaMinima });
catalogos.registrar(server, router);
atendimentos.registrar(server, router, { usuarios }); // antes de `regras`: completa o corpo (número, data) que ela valida
regras.registrar(server, router, { usuarios });
relatorios.registrar(server, router, { usuarios });
server.use(router);
server.listen(PORTA, () => console.log(`API em http://localhost:${PORTA}  (login: POST /auth/login)`));
