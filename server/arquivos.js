// Arquivos enviados pelo sistema: fotos (responsável, paciente e usuário), logomarca da clínica (RF-41) e resultados de
// exames (RF-50). O conteúdo fica em server/uploads/<categoria>/<id>.<ext>; o db.json guarda só os metadados (coleção `arquivos`).
// O tipo é conferido pelos primeiros bytes (não pelo nome nem pelo Content-Type enviado). O download exige sessão válida.
// Em produção: armazenamento de objetos (S3, Azure Blob etc.) com URL assinada, antivírus e política de retenção.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PRONTUARIO } = require('./permissoes');

const PASTA = path.join(__dirname, 'uploads');
const MB = 1024 * 1024;
const IMAGENS = ['image/jpeg', 'image/png', 'image/webp'];
const CATEGORIAS = {
  foto: { rotulo: 'foto', tipos: IMAGENS, maxBytes: 3 * MB },
  logo: { rotulo: 'logomarca', tipos: IMAGENS, maxBytes: 2 * MB },
  exame: { rotulo: 'resultado de exame', tipos: [...IMAGENS, 'application/pdf'], maxBytes: 20 * MB },
  tcle: { rotulo: 'TCLE assinado', tipos: [...IMAGENS, 'application/pdf'], maxBytes: 20 * MB },
};
const EXTENSAO = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
/** Maior corpo aceito em POST /arquivos (usado no body-parser do server.js). */
const LIMITE_UPLOAD = `${Math.max(...Object.values(CATEGORIAS).map((c) => c.maxBytes)) / MB + 1}mb`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Tipo real do arquivo pelos primeiros bytes (assinatura). */
function tipoReal(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

/** Nome exibido: sem caminho, sem caracteres de controle, até 120 caracteres. */
const nomeSeguro = (s) => String(s ?? '').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"|?*]/g, '').trim().slice(0, 120);

/** Metadados devolvidos ao navegador (sem o caminho no disco). */
const publico = ({ arquivo, ...resto }) => resto;

function semear(db) {
  if (db.arquivos) return false;
  db.arquivos = [];
  return true;
}

/** `id` aponta para um arquivo existente da categoria? (usado ao salvar cadastros com foto ou logomarca) */
function arquivoValido(db, id, categoria) {
  return typeof id === 'string' && (db.arquivos ?? []).some((a) => a.id === id && a.categoria === categoria);
}

/**
 * Normaliza o campo de arquivo de um cadastro: vazio vira null; id inexistente ou de outra categoria é recusado.
 * Devolve `{ valor }` ou `{ erro }`.
 */
function normalizarReferencia(db, valor, categoria) {
  if (valor === undefined || valor === null || valor === '') return { valor: null };
  if (!arquivoValido(db, valor, categoria)) return { erro: `${CATEGORIAS[categoria].rotulo[0].toUpperCase()}${CATEGORIAS[categoria].rotulo.slice(1)} não encontrada. Envie o arquivo de novo.` };
  return { valor };
}

function registrar(server, router) {
  const recusar = (res, status, message) => res.status(status).json({ message });

  // ---- envio: corpo binário (o navegador manda o próprio arquivo), ?categoria=foto|logo|exame&nome=... ----
  server.post('/arquivos', (req, res) => {
    const categoria = String(req.query.categoria ?? '');
    const cat = CATEGORIAS[categoria];
    if (!cat) return recusar(res, 422, 'Categoria de arquivo inválida.');
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) return recusar(res, 422, 'Envie o arquivo.');
    if (buf.length > cat.maxBytes) return recusar(res, 413, `O arquivo passa de ${cat.maxBytes / MB} MB.`);
    const tipo = tipoReal(buf);
    if (!tipo || !cat.tipos.includes(tipo)) {
      return recusar(res, 415, categoria === 'exame' ? 'Envie PDF ou imagem (JPG, PNG ou WebP).' : 'Envie uma imagem JPG, PNG ou WebP.');
    }

    const id = crypto.randomUUID();
    const relativo = `${categoria}/${id}.${EXTENSAO[tipo]}`;
    fs.mkdirSync(path.join(PASTA, categoria), { recursive: true });
    fs.writeFileSync(path.join(PASTA, relativo), buf);

    const u = req.usuario;
    const meta = {
      id, categoria, nome: nomeSeguro(req.query.nome) || `${cat.rotulo}.${EXTENSAO[tipo]}`, tipo, tamanho: buf.length,
      arquivo: relativo, enviadoPor: { id: u.id, nome: u.nome }, enviadoEm: new Date().toISOString(),
    };
    router.db.get('arquivos').push(meta).write();
    res.status(201).json(publico(meta));
  });

  // ---- conteúdo (exige sessão: o navegador busca com o token e mostra como blob) ----
  server.get(/^\/arquivos\/([0-9a-f-]{36})\/conteudo$/, (req, res) => {
    const id = req.params[0];
    if (!UUID.test(id)) return recusar(res, 404, 'Arquivo não encontrado.');
    const meta = (router.db.getState().arquivos ?? []).find((a) => a.id === id);
    const caminho = meta && path.join(PASTA, meta.arquivo);
    // resultado de exame e TCLE identificam o paciente e o responsável: só quem acessa o prontuário (RNF-04)
    if (meta && ['exame', 'tcle'].includes(meta.categoria) && !req.usuario.perfis.some((p) => PRONTUARIO.includes(p.perfil))) return recusar(res, 403, 'Seu perfil não tem acesso a este arquivo.');
    if (!meta || !caminho.startsWith(PASTA + path.sep) || !fs.existsSync(caminho)) return recusar(res, 404, 'Arquivo não encontrado.');
    res.setHeader('Content-Type', meta.tipo);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(meta.nome)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // o conteúdo de um id nunca muda (trocar a foto gera outro id)
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.sendFile(caminho);
  });

  server.get('/arquivos/:id', (req, res) => {
    const meta = (router.db.getState().arquivos ?? []).find((a) => a.id === req.params.id);
    return meta ? res.json(publico(meta)) : recusar(res, 404, 'Arquivo não encontrado.');
  });

  // arquivos não são listados, alterados nem apagados pela API genérica
  server.all(/^\/arquivos(\/.*)?$/, (req, res) => recusar(res, 405, 'Operação não permitida.'));
}

module.exports = { semear, registrar, arquivoValido, normalizarReferencia, LIMITE_UPLOAD, CATEGORIAS };
