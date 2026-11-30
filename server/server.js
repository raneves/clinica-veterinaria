// API mock: json-server 0.17 + autenticação (token assinado com HMAC, sessão deslizante, bloqueio por tentativas,
// recuperação de senha) + regras de negócio (server/regras.js) + buscas (server/pacientes.js).
// Usuários e senhas: server/users.json. Textos e limites de segurança: db.json > config.
// (Mock de desenvolvimento: NÃO é segurança de produção.)
const jsonServer = require('json-server');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const pacientes = require('./pacientes');
const regras = require('./regras');
const sinais = require('./sinais');

const ARQUIVO_USUARIOS = path.join(__dirname, 'users.json');
const usuarios = JSON.parse(fs.readFileSync(ARQUIVO_USUARIOS, 'utf8'));
const salvarUsuarios = () => fs.writeFileSync(ARQUIVO_USUARIOS, JSON.stringify(usuarios, null, 2) + '\n');

const PORTA = Number(process.env.PORT ?? 3000);
const SEGREDO = process.env.TOKEN_SECRET ?? 'segredo-somente-para-desenvolvimento';

const server = jsonServer.create();
const router = jsonServer.router(path.join(__dirname, 'db.json'));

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
  return usuarios.find((x) => [x.usuario, x.email].some((v) => v.toLowerCase() === chave));
};

// ---- bloqueio por tentativas ----
const falhas = new Map(); // usuário -> { n, ate }

server.use(jsonServer.defaults({ logger: true }));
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
  res.json({ produto, sso, seguranca: seguranca() });
});

server.post('/auth/login', (req, res) => {
  const { usuario, senha } = req.body ?? {};
  const chave = String(usuario ?? '').trim().toLowerCase();
  const { maxTentativas, bloqueioMinutos, sessaoMinutos } = seguranca();

  const f = falhas.get(chave);
  if (f?.ate && f.ate > Date.now()) {
    return res.status(423).json({ message: 'Acesso bloqueado temporariamente.', bloqueadoAteMin: Math.ceil((f.ate - Date.now()) / 60_000) });
  }

  const u = achar(usuario);
  if (!u || u.senha !== senha) {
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
  res.json({
    token: gerarToken('sessao', u.id, sessaoMinutos),
    usuario: { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil },
    clinicas: todas.filter((c) => u.clinicas.includes(c.id)),
  });
});

// Recuperação de senha: resposta sempre igual (não revela se o usuário existe). Em desenvolvimento devolve o link,
// porque não há envio real de e-mail.
server.post('/auth/recuperar-senha', (req, res) => {
  const u = achar(req.body?.usuario);
  const resposta = { message: 'Se o usuário existir, enviamos as instruções para o e-mail cadastrado.' };
  if (u) {
    const token = gerarToken('reset', u.id, seguranca().recuperacaoMinutos, { v: impressaoDaSenha(u) });
    const link = `/redefinir-senha?token=${token}`;
    console.log(`[recuperar-senha] ${u.usuario}: ${link}`);
    if (emDesenvolvimento()) resposta.linkDev = link;
  }
  res.status(202).json(resposta);
});

server.post('/auth/redefinir-senha', (req, res) => {
  const { token, novaSenha } = req.body ?? {};
  const p = lerToken(token, 'reset');
  const u = p && usuarios.find((x) => x.id === p.sub);
  if (!u || p.v !== impressaoDaSenha(u)) return res.status(400).json({ message: 'Link inválido, expirado ou já utilizado. Peça um novo.' });

  const { senhaMinima } = seguranca();
  if (typeof novaSenha !== 'string' || novaSenha.length < senhaMinima) {
    return res.status(422).json({ message: `A nova senha deve ter ao menos ${senhaMinima} caracteres.` });
  }
  if (novaSenha === u.senha) return res.status(422).json({ message: 'A nova senha deve ser diferente da atual.' });

  u.senha = novaSenha;
  salvarUsuarios();
  falhas.delete(u.usuario.toLowerCase());
  falhas.delete(u.email.toLowerCase());
  res.json({ message: 'Senha redefinida. Entre com a nova senha.' });
});

// ---------- protegido: sessão válida; cada uso renova o prazo (expira após N min sem uso) ----------
server.use((req, res, next) => {
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const p = lerToken(token, 'sessao');
  if (!p) return res.status(401).json({ message: 'Sessão expirada ou inválida.' });
  res.setHeader('X-Token-Renovado', gerarToken('sessao', p.sub, seguranca().sessaoMinutos));
  next();
});

pacientes.registrar(server, router);
sinais.registrar(server, router);
server.get('/usuarios', (req, res) => {
  // lista sem senha; `?comCrmv=true` devolve só médicos-veterinários com CRMV ativo (candidatos a RT)
  const lista = usuarios
    .filter((u) => req.query.comCrmv !== 'true' || u.crmv?.situacao === 'ATIVO')
    .map(({ id, nome, usuario, email, perfil, crmv }) => ({ id, nome, login: usuario, email, perfil, ativo: true, crmv: crmv ?? null }));
  res.json(lista);
});
regras.registrar(server, router, { usuarios });
server.use(router);
server.listen(PORTA, () => console.log(`API em http://localhost:${PORTA}  (login: POST /auth/login)`));
