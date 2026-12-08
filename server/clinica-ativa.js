// Clínica ativa da sessão. O navegador envia `X-Clinica` em toda chamada; a API:
//   1. confere que o usuário atua nessa clínica (senão 403);
//   2. passa a tratar o usuário só com o perfil que ele tem NESSA clínica (professor numa, aluno noutra);
//   3. filtra por clínica as filas de trabalho. Responsáveis, pacientes e a ficha do animal são compartilhados
//      entre as clínicas (como a carteirinha de vacinação): o histórico acompanha o animal.
const COM_CLINICA = ['atendimentos', 'agendaHoje', 'retornos', 'filaRevisao', 'meusAtendimentos'];
const ROTAS_COM_CLINICA = ['retornos-previstos'];
const CLINICA_PADRAO = 'lda';

function registrar(server, router) {
  /** Dados de demonstração criados antes de existir clínica ativa pertencem à clínica piloto. */
  const db = router.db;
  let mudou = false;
  for (const colecao of COM_CLINICA) {
    for (const linha of db.get(colecao).value() ?? []) if (!linha.clinicaId) { linha.clinicaId = CLINICA_PADRAO; mudou = true; }
  }
  if (mudou) db.write();

  server.use((req, res, next) => {
    const u = req.usuario;
    if (!u) return next();
    const pedida = String(req.headers['x-clinica'] ?? '').trim();
    const clinicaId = pedida || u.perfis[0]?.clinicaId;
    const perfisNaClinica = u.perfis.filter((p) => p.clinicaId === clinicaId);
    if (!perfisNaClinica.length) return res.status(403).json({ message: 'Você não atua nesta clínica.', campos: ['clinica'] });
    req.clinicaId = clinicaId;
    req.perfilAtivo = perfisNaClinica[0].perfil;

    // "Minha conta" altera o cadastro real do usuário (todas as clínicas); as demais rotas veem só o perfil da clínica ativa.
    if (!req.path.startsWith('/minha-conta')) req.usuario = { ...u, perfis: perfisNaClinica };

    const [, colecao, resto] = req.path.split('/');
    if (req.method === 'GET' && !resto && COM_CLINICA.includes(colecao) && !req.query.clinicaId) req.query.clinicaId = clinicaId;
    if (req.method === 'GET' && ROTAS_COM_CLINICA.includes(colecao) && !req.query.clinicaId) req.query.clinicaId = clinicaId;
    if (req.method === 'POST' && !resto && COM_CLINICA.includes(colecao) && req.body && typeof req.body === 'object' && !req.body.clinicaId) req.body.clinicaId = clinicaId;
    next();
  });
}

module.exports = { registrar };
