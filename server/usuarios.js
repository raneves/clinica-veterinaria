// Gestão de usuários (RF-40, modelo v1.1): cadastro, alteração, desativação e reativação. Só o perfil ADMINISTRADOR gerencia.
// Perfil por clínica, CRMV obrigatório para professor e RT, aluno vinculado a turma e semestre, desativação sem apagar histórico.
const { digitos, cpfValido, telefoneValido } = require('./validadores');
const { normalizarReferencia } = require('./arquivos');
const { semAcento } = require('./texto');
const { hojeIso } = require('./datas');

const PERFIS = ['recepcao', 'aluno', 'professor', 'coord', 'pesquisador', 'rt', 'admin'];
const PERFIS_COM_CRMV = ['professor', 'rt'];
const SITUACOES_CRMV = ['ATIVO', 'SUSPENSO', 'CANCELADO'];
const norm = semAcento;

const ehAdmin = (u) => !!u && u.ativo !== false && u.perfis.some((p) => p.perfil === 'admin');
/** Visão completa (sem a senha). */
const completo = (u) => { const { senha, falhasLogin, ...resto } = u; return { ...resto, perfil: u.perfis[0]?.perfil ?? null }; };
/** Visão mínima para quem não é administrador (ex.: tela do RT precisa do nome e do CRMV). */
const minimo = (u) => ({ id: u.id, nome: u.nome, ativo: u.ativo !== false, crmv: u.crmv ?? null, perfil: u.perfis[0]?.perfil ?? null, fotoId: u.fotoId ?? null });

function registrar(server, router, { usuarios, salvar, senhaMinima }) {
  const erro = (status, message, campos) => ({ erro: { status, message, campos } });
  const enviar = (res, e) => res.status(e.status).json({ message: e.message, ...(e.campos ? { campos: e.campos } : {}) });
  const exigirAdmin = (req, res, next) => (ehAdmin(req.usuario) ? next() : res.status(403).json({ message: 'Apenas o administrador pode gerenciar usuários.' }));
  const adminsAtivos = (exceto) => usuarios.filter((u) => u.id !== exceto && ehAdmin(u)).length;

  /** Valida o corpo e devolve os dados normalizados (ou o erro). `atual` = usuário em edição. */
  function validar(corpo, atual) {
    const db = router.db.getState();
    const nome = String(corpo.nome ?? '').trim();
    const login = String(corpo.login ?? '').trim();
    const email = String(corpo.email ?? '').trim().toLowerCase();
    const faltando = [['nome', nome, 'Nome'], ['login', login, 'Login'], ['email', email, 'E-mail']].filter(([, v]) => !v);
    if (faltando.length) return erro(422, `Preencha: ${faltando.map((f) => f[2]).join(', ')}.`, faltando.map((f) => f[0]));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro(422, 'E-mail inválido.', ['email']);
    if (usuarios.some((u) => u.id !== atual?.id && u.login.toLowerCase() === login.toLowerCase())) return erro(409, 'Já existe um usuário com este login.', ['login']);
    if (usuarios.some((u) => u.id !== atual?.id && u.email.toLowerCase() === email)) return erro(409, 'Já existe um usuário com este e-mail.', ['email']);

    const cpf = digitos(corpo.cpf);
    if (cpf && !cpfValido(cpf)) return erro(422, 'CPF inválido.', ['cpf']);
    const dono = cpf && usuarios.find((u) => u.id !== atual?.id && u.cpf === cpf);
    if (dono) return erro(409, `CPF já cadastrado para ${dono.nome}.`, ['cpf']);

    const senha = corpo.senha === undefined || corpo.senha === null ? '' : String(corpo.senha);
    if (!atual && !senha) return erro(422, 'Informe a senha inicial.', ['senha']);
    if (senha && senha.length < senhaMinima()) return erro(422, `A senha deve ter ao menos ${senhaMinima()} caracteres.`, ['senha']);

    const perfis = Array.isArray(corpo.perfis) ? corpo.perfis.map((p) => ({ clinicaId: String(p.clinicaId), perfil: String(p.perfil) })) : [];
    if (!perfis.length) return erro(422, 'Informe ao menos uma clínica com o perfil de acesso.', ['perfis']);
    const vistos = new Set();
    for (const p of perfis) {
      if (!PERFIS.includes(p.perfil)) return erro(422, 'Perfil inválido.', ['perfis']);
      if (!db.clinicas.some((c) => c.id === p.clinicaId)) return erro(422, 'Clínica não encontrada.', ['perfis']);
      if (vistos.has(`${p.clinicaId}|${p.perfil}`)) return erro(422, 'Perfil repetido na mesma clínica.', ['perfis']);
      vistos.add(`${p.clinicaId}|${p.perfil}`);
    }

    // CRMV obrigatório para professor e responsável técnico (equivale ao gatilho tg_usuario_perfil_crmv)
    const c = corpo.crmv ?? {};
    const exigeCrmv = perfis.some((p) => PERFIS_COM_CRMV.includes(p.perfil));
    const informouCrmv = !!(String(c.numero ?? '').trim() || String(c.uf ?? '').trim());
    let crmv = null;
    if (exigeCrmv || informouCrmv) {
      const numero = String(c.numero ?? '').trim();
      const uf = String(c.uf ?? '').trim().toUpperCase();
      if (!/^[A-Za-z0-9]{1,10}$/.test(numero)) return erro(422, exigeCrmv ? 'Professor e responsável técnico precisam do número do CRMV (até 10 caracteres).' : 'Número do CRMV inválido.', ['crmv']);
      if (!/^[A-Z]{2}$/.test(uf)) return erro(422, 'Informe a UF do CRMV.', ['crmv']);
      const situacao = String(c.situacao ?? 'ATIVO').toUpperCase();
      if (!SITUACOES_CRMV.includes(situacao)) return erro(422, 'Situação do CRMV inválida.', ['crmv']);
      if (usuarios.some((u) => u.id !== atual?.id && u.crmv && u.crmv.numero === numero && u.crmv.uf === uf)) return erro(409, 'Este CRMV já está cadastrado para outro usuário.', ['crmv']);
      crmv = { numero, uf, situacao, verificadoEm: c.verificadoEm || null };
    }

    // aluno vinculado a turma e semestre
    let vinculoAluno = null;
    if (perfis.some((p) => p.perfil === 'aluno')) {
      const turmaId = Number(corpo.vinculoAluno?.turmaId);
      const semestre = Number(corpo.vinculoAluno?.semestreCurso);
      if (!(db.turmas ?? []).some((t) => t.id === turmaId)) return erro(422, 'Aluno precisa estar vinculado a uma turma.', ['vinculoAluno']);
      if (!Number.isInteger(semestre) || semestre < 1 || semestre > 12) return erro(422, 'O semestre do curso deve ser de 1 a 12.', ['vinculoAluno']);
      vinculoAluno = { turmaId, semestreCurso: semestre };
    }

    // sempre deve restar um administrador ativo
    if (atual && ehAdmin(atual) && !perfis.some((p) => p.perfil === 'admin') && adminsAtivos(atual.id) === 0) {
      return erro(409, 'Deve haver ao menos um administrador ativo no sistema.', ['perfis']);
    }
    // foto (opcional): id de um arquivo enviado em POST /arquivos?categoria=foto; aparece na barra superior
    const foto = normalizarReferencia(db, corpo.fotoId, 'foto');
    if (foto.erro) return erro(422, foto.erro, ['fotoId']);

    return { dados: { nome, login, email, cpf, perfis, crmv, vinculoAluno, senha, fotoId: foto.valor } };
  }

  // ---- consulta ----
  server.get('/usuarios', (req, res) => {
    if (!ehAdmin(req.usuario)) {
      const lista = usuarios.filter((u) => req.query.comCrmv !== 'true' || (u.ativo !== false && u.crmv?.situacao === 'ATIVO')).map(minimo);
      return res.json(lista);
    }
    const q = norm(req.query.q);
    let lista = usuarios.filter((u) => {
      if (q && ![u.nome, u.login, u.email].some((v) => norm(v).includes(q))) return false;
      if (req.query.ativo === 'true' && u.ativo === false) return false;
      if (req.query.ativo === 'false' && u.ativo !== false) return false;
      if (req.query.bloqueado === 'true' && !u.bloqueadoEm) return false;
      if (req.query.perfil && !u.perfis.some((p) => p.perfil === req.query.perfil)) return false;
      if (req.query.comCrmv === 'true' && !(u.ativo !== false && u.crmv?.situacao === 'ATIVO')) return false;
      return true;
    });
    const campo = ['nome', 'login', 'email'].includes(req.query._sort) ? req.query._sort : 'nome';
    const sinal = req.query._order === 'desc' ? -1 : 1;
    lista = lista.sort((a, b) => sinal * norm(a[campo]).localeCompare(norm(b[campo])));
    const total = lista.length;
    const limite = Math.min(Number(req.query._limit) || total, 200);
    const pagina = Math.max(Number(req.query._page) || 1, 1);
    res.setHeader('X-Total-Count', String(total));
    res.json((req.query._page ? lista.slice((pagina - 1) * limite, pagina * limite) : lista).map(completo));
  });

  server.get('/usuarios/:id', exigirAdmin, (req, res) => {
    const u = usuarios.find((x) => x.id === Number(req.params.id));
    return u ? res.json(completo(u)) : res.status(404).json({ message: 'Usuário não encontrado.' });
  });

  // ---- escrita (só administrador) ----
  server.post('/usuarios', exigirAdmin, (req, res) => {
    const r = validar(req.body ?? {}, null);
    if (r.erro) return enviar(res, r.erro);
    const novo = { id: Math.max(0, ...usuarios.map((u) => u.id)) + 1, ...r.dados, ativo: true, desativadoEm: null, motivoDesativacao: null, falhasLogin: 0, bloqueadoEm: null };
    usuarios.push(novo);
    salvar();
    res.status(201).json(completo(novo));
  });

  server.put('/usuarios/:id', exigirAdmin, (req, res) => {
    const atual = usuarios.find((x) => x.id === Number(req.params.id));
    if (!atual) return res.status(404).json({ message: 'Usuário não encontrado.' });
    const r = validar(req.body ?? {}, atual);
    if (r.erro) return enviar(res, r.erro);
    const { senha, ...resto } = r.dados;
    Object.assign(atual, resto);
    if (senha) atual.senha = senha;
    salvar();
    res.json(completo(atual));
  });

  server.post('/usuarios/:id/desativar', exigirAdmin, (req, res) => {
    const u = usuarios.find((x) => x.id === Number(req.params.id));
    if (!u) return res.status(404).json({ message: 'Usuário não encontrado.' });
    const motivo = String(req.body?.motivo ?? '').trim();
    if (motivo.length < 3) return res.status(422).json({ message: 'Informe o motivo da desativação.', campos: ['motivo'] });
    if (u.id === req.usuario.id) return res.status(409).json({ message: 'Você não pode desativar o seu próprio usuário.' });
    if (ehAdmin(u) && adminsAtivos(u.id) === 0) return res.status(409).json({ message: 'Deve haver ao menos um administrador ativo no sistema.' });
    u.ativo = false;
    u.desativadoEm = hojeIso();
    u.motivoDesativacao = motivo;
    salvar();
    res.json(completo(u));
  });

  server.post('/usuarios/:id/reativar', exigirAdmin, (req, res) => {
    const u = usuarios.find((x) => x.id === Number(req.params.id));
    if (!u) return res.status(404).json({ message: 'Usuário não encontrado.' });
    u.ativo = true; u.desativadoEm = null; u.motivoDesativacao = null;
    salvar();
    res.json(completo(u));
  });

  // bloqueio por tentativas de login (RNF-04): só o administrador libera; trocar a senha ou reativar não desbloqueia
  server.post('/usuarios/:id/desbloquear', exigirAdmin, (req, res) => {
    const u = usuarios.find((x) => x.id === Number(req.params.id));
    if (!u) return res.status(404).json({ message: 'Usuário não encontrado.' });
    if (!u.bloqueadoEm) return res.status(409).json({ message: 'Este usuário não está bloqueado.' });
    u.falhasLogin = 0; u.bloqueadoEm = null;
    salvar();
    res.json(completo(u));
  });

  // ---- minha conta: cada usuário altera os próprios dados de contato e a própria senha ----
  const CAMPOS_CONTATO = ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'municipio', 'uf'];
  const minhaConta = (u) => {
    const { senha, ativo, desativadoEm, motivoDesativacao, falhasLogin, bloqueadoEm, ...resto } = u;
    const base = { telefone: '', fotoId: null, ...Object.fromEntries(CAMPOS_CONTATO.map((c) => [c, ''])) };
    return { ...base, ...resto };
  };

  server.get('/minha-conta', (req, res) => res.json(minhaConta(req.usuario)));

  server.put('/minha-conta', (req, res) => {
    const u = req.usuario;
    const c = req.body ?? {};
    const nome = String(c.nome ?? '').trim();
    const email = String(c.email ?? '').trim().toLowerCase();
    const telefone = digitos(c.telefone);
    const cep = digitos(c.cep);
    const uf = String(c.uf ?? '').trim().toUpperCase();
    if (nome.length < 3) return res.status(422).json({ message: 'Informe o nome completo.', campos: ['nome'] });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(422).json({ message: 'E-mail inválido.', campos: ['email'] });
    if (usuarios.some((x) => x.id !== u.id && x.email.toLowerCase() === email)) return res.status(409).json({ message: 'Já existe um usuário com este e-mail.', campos: ['email'] });
    if (telefone && !telefoneValido(telefone)) return res.status(422).json({ message: 'Telefone inválido. Informe DDD e número.', campos: ['telefone'] });
    if (cep && cep.length !== 8) return res.status(422).json({ message: 'CEP inválido.', campos: ['cep'] });
    if (uf && !/^[A-Z]{2}$/.test(uf)) return res.status(422).json({ message: 'UF inválida.', campos: ['uf'] });
    const texto = (v) => String(v ?? '').trim();
    Object.assign(u, {
      nome, email, telefone, cep, uf,
      logradouro: texto(c.logradouro), numero: texto(c.numero), complemento: texto(c.complemento),
      bairro: texto(c.bairro), municipio: texto(c.municipio),
    });
    salvar();
    res.json(minhaConta(u));
  });

  // foto do próprio usuário: troca na hora (a barra superior passa a mostrá-la); null remove e volta à foto padrão
  server.put('/minha-conta/foto', (req, res) => {
    const foto = normalizarReferencia(router.db.getState(), req.body?.fotoId, 'foto');
    if (foto.erro) return res.status(422).json({ message: foto.erro, campos: ['fotoId'] });
    req.usuario.fotoId = foto.valor;
    salvar();
    res.json(minhaConta(req.usuario));
  });

  server.post('/minha-conta/senha', (req, res) => {
    const u = req.usuario;
    const { senhaAtual, novaSenha } = req.body ?? {};
    // 422 (e não 401): senha atual errada não deve ser confundida com sessão expirada
    if (senhaAtual !== u.senha) return res.status(422).json({ message: 'A senha atual está incorreta.', campos: ['senhaAtual'] });
    if (typeof novaSenha !== 'string' || novaSenha.length < senhaMinima()) return res.status(422).json({ message: `A nova senha deve ter ao menos ${senhaMinima()} caracteres.`, campos: ['novaSenha'] });
    if (novaSenha === u.senha) return res.status(422).json({ message: 'A nova senha deve ser diferente da atual.', campos: ['novaSenha'] });
    u.senha = novaSenha;
    salvar();
    res.json({ message: 'Senha alterada.' });
  });

  // desativa-se, não se apaga (preserva o histórico)
  server.delete('/usuarios/:id', (req, res) => res.status(409).json({ message: 'Usuários não são apagados. Desative o usuário para manter o histórico.' }));
}

module.exports = { registrar, PERFIS, ehAdmin };
