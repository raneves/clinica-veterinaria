// Regras de negócio do mock (validação, integridade e numeração) conforme o modelo de dados v1.1.
// Em produção, ficam na API real (banco + gatilhos).
const { digitos, cpfValido, cnpjValido, maiorDeIdade, telefoneValido } = require('./validadores');
const { normalizarReferencia } = require('./arquivos');
const { semAcentoTrim } = require('./texto');
const norm = semAcentoTrim;

const OBRIGATORIOS = {
  responsaveis: ['nome', 'cpf', 'dataNascimento', 'telefone', 'municipio', 'uf'],
  animais: ['responsavelId', 'nome', 'especieId', 'sexo', 'nascimento'],
  atendimentos: ['animalId', 'data', 'tipo', 'status'],
  prescricoes: ['animalId', 'data', 'medicamento'],
  exames: ['animalId', 'data', 'nome'],
  vacinas: ['animalId', 'nome', 'data'],
  responsaveisTecnicos: ['clinicaId', 'usuarioId', 'artNumero', 'vigenciaInicio'],
};
const ROTULOS = {
  nome: 'Nome', cpf: 'CPF', dataNascimento: 'Data de nascimento', telefone: 'Telefone', municipio: 'Município', uf: 'UF',
  responsavelId: 'Responsável', especieId: 'Espécie', sexo: 'Sexo', nascimento: 'Data de nascimento', animalId: 'Paciente',
  data: 'Data', tipo: 'Tipo', status: 'Situação', medicamento: 'Medicamento', clinicaId: 'Clínica', usuarioId: 'Usuário',
  artNumero: 'Número da ART', vigenciaInicio: 'Início da vigência',
};
const DEPENDENTES_DO_ANIMAL = ['atendimentos', 'prescricoes', 'exames', 'vacinas', 'pesagens'];
const AUXILIARES_DO_ANIMAL = ['agendaHoje', 'retornos', 'filaRevisao', 'meusAtendimentos'];
const pad = (n, t) => String(n).padStart(t, '0');
const { hojeIso } = require('./datas');
const diaAnterior = (iso) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

function registrar(server, router, { usuarios }) {
  const estado = () => router.db.getState();
  const proximo = (lista, extrair) => Math.max(0, ...lista.map(extrair).filter(Number.isFinite)) + 1;
  const recusar = (res, status, message, campos) => res.status(status).json({ message, ...(campos ? { campos } : {}) });

  // ---- validação, normalização e numeração (POST/PUT) ----
  server.use((req, res, next) => {
    const [, colecao, idPath] = req.path.split('/');
    const exigidos = OBRIGATORIOS[colecao];
    if (!exigidos || !['POST', 'PUT'].includes(req.method)) return next();

    const corpo = req.body ?? {};
    const faltando = exigidos.filter((c) => corpo[c] === undefined || corpo[c] === null || String(corpo[c]).trim() === '');
    if (faltando.length) return recusar(res, 422, `Preencha: ${faltando.map((c) => ROTULOS[c] ?? c).join(', ')}.`, faltando);

    const db = estado();
    const idAtual = Number(idPath) || null;

    // RF-01 v1.1: CPF obrigatório, válido e único; CNPJ opcional e válido; maior de 18 anos; telefone só dígitos
    if (colecao === 'responsaveis') {
      for (const c of ['telefone', 'telefone2', 'cpf', 'cnpj', 'cep']) if (corpo[c] !== undefined) corpo[c] = digitos(corpo[c]);
      if (!cpfValido(corpo.cpf)) return recusar(res, 422, 'CPF inválido.', ['cpf']);
      const dono = db.responsaveis.find((r) => r.cpf === corpo.cpf && r.id !== idAtual);
      if (dono) return recusar(res, 409, `CPF já cadastrado para ${dono.nome}.`, ['cpf']);
      if (corpo.cnpj && !cnpjValido(corpo.cnpj)) return recusar(res, 422, 'CNPJ inválido.', ['cnpj']);
      if (!telefoneValido(corpo.telefone)) return recusar(res, 422, 'Telefone deve ter 10 ou 11 dígitos (com DDD).', ['telefone']);
      if (corpo.telefone2 && !telefoneValido(corpo.telefone2)) return recusar(res, 422, 'Outro telefone deve ter 10 ou 11 dígitos (com DDD).', ['telefone2']);
      if (!maiorDeIdade(corpo.dataNascimento)) return recusar(res, 422, 'O responsável deve ter 18 anos ou mais.', ['dataNascimento']);
      // foto da pessoa (opcional): id de um arquivo enviado em POST /arquivos?categoria=foto
      const foto = normalizarReferencia(db, corpo.fotoId, 'foto');
      if (foto.erro) return recusar(res, 422, foto.erro, ['fotoId']);
      corpo.fotoId = foto.valor;
      corpo.ativo ??= true;
    }

    // RF-02 v1.1: espécie e raça em lista; "não convencional" exige descrição; raça da mesma espécie
    if (colecao === 'animais') {
      if (!db.responsaveis.some((r) => r.id === Number(corpo.responsavelId))) return recusar(res, 422, 'Responsável não encontrado.', ['responsavelId']);
      const especie = db.especies.find((e) => e.id === Number(corpo.especieId) && e.ativo);
      if (!especie) return recusar(res, 422, 'Espécie inválida.', ['especieId']);
      if (especie.exigeDescricao && !String(corpo.especieDescricao ?? '').trim()) return recusar(res, 422, 'Descreva a espécie (não convencional).', ['especieDescricao']);
      if (!['M', 'F'].includes(corpo.sexo)) return recusar(res, 422, 'Sexo deve ser M ou F.', ['sexo']);
      const raca = corpo.racaId ? db.racas.find((r) => r.id === Number(corpo.racaId)) : null;
      if (corpo.racaId && (!raca || raca.especieId !== especie.id)) return recusar(res, 422, 'A raça deve pertencer à espécie escolhida.', ['racaId']);
      // RF-49: a pelagem da lista precisa servir para a raça (lista sem raças = vale para todas). Valor antigo fora da lista é mantido.
      corpo.pelagem = String(corpo.pelagem ?? '').trim();
      const pelagem = corpo.pelagem && (db.pelagens ?? []).find((p) => norm(p.nome) === norm(corpo.pelagem));
      if (pelagem && pelagem.racaIds?.length && raca && !pelagem.racaIds.includes(raca.id)) {
        return recusar(res, 422, `A pelagem ${pelagem.nome} não está cadastrada para a raça ${raca.nome}.`, ['pelagem']);
      }
      // RF-54: no cadastro novo já podem vir outros responsáveis; depois, a inclusão tem rota própria (/animais/:id/responsaveis)
      if (req.method === 'POST') {
        const vinculos = db.dominios?.vinculosResponsavel ?? [];
        const outros = (Array.isArray(corpo.outrosResponsaveis) ? corpo.outrosResponsaveis : []).map((o) => ({ responsavelId: Number(o?.responsavelId), vinculo: String(o?.vinculo ?? '').trim() }));
        if (outros.some((o) => !db.responsaveis.some((r) => r.id === o.responsavelId && r.ativo !== false))) return recusar(res, 422, 'Responsável não encontrado.', ['outrosResponsaveis']);
        if (outros.some((o) => !vinculos.includes(o.vinculo))) return recusar(res, 422, 'Escolha o vínculo de cada responsável.', ['outrosResponsaveis']);
        if (outros.some((o) => o.responsavelId === Number(corpo.responsavelId))) return recusar(res, 422, 'O responsável principal não pode estar também na lista dos outros responsáveis.', ['outrosResponsaveis']);
        corpo.outrosResponsaveis = outros.filter((o, i) => outros.findIndex((x) => x.responsavelId === o.responsavelId) === i);
        corpo.historicoPrincipal = [];
      }
      // foto do animal (opcional)
      const foto = normalizarReferencia(db, corpo.fotoId, 'foto');
      if (foto.erro) return recusar(res, 422, foto.erro, ['fotoId']);
      corpo.fotoId = foto.valor;
      corpo.especieId = especie.id; corpo.racaId = raca?.id ?? null; corpo.castrado = !!corpo.castrado;
      corpo.especieDescricao = especie.exigeDescricao ? String(corpo.especieDescricao).trim() : '';
      corpo.especie = especie.nome; corpo.raca = raca?.nome ?? '';
    }
    if (DEPENDENTES_DO_ANIMAL.includes(colecao) && !db.animais.some((a) => a.id === Number(corpo.animalId))) {
      return recusar(res, 422, 'Paciente não encontrado.', ['animalId']);
    }

    // RF-40 v1.1: RT é médico-veterinário (CRMV ativo) com ART; um RT vigente por clínica
    if (colecao === 'responsaveisTecnicos') {
      const u = usuarios.find((x) => x.id === Number(corpo.usuarioId));
      if (!u || u.ativo === false || !u.crmv || u.crmv.situacao !== 'ATIVO') return recusar(res, 422, 'O responsável técnico precisa ser médico-veterinário com CRMV ativo.', ['usuarioId']);
      if (!db.clinicas.some((c) => c.id === corpo.clinicaId)) return recusar(res, 422, 'Clínica não encontrada.', ['clinicaId']);
      if (corpo.artEmissao && corpo.artValidade && corpo.artValidade < corpo.artEmissao) return recusar(res, 422, 'A validade da ART não pode ser anterior à emissão.', ['artValidade']);
      if (corpo.vigenciaFim && corpo.vigenciaFim < corpo.vigenciaInicio) return recusar(res, 422, 'O fim da vigência não pode ser anterior ao início.', ['vigenciaFim']);
      const vigentes = db.responsaveisTecnicos.filter((r) => r.clinicaId === corpo.clinicaId && !r.vigenciaFim && r.id !== idAtual);
      if (!corpo.vigenciaFim && vigentes.length) {
        if (req.method === 'PUT') return recusar(res, 409, 'Já existe um responsável técnico vigente nesta clínica. Encerre a vigência dele antes.');
        // novo RT: encerra o anterior no dia anterior ao início da nova vigência
        vigentes.forEach((v) => router.db.get('responsaveisTecnicos').find({ id: v.id }).assign({ vigenciaFim: diaAnterior(corpo.vigenciaInicio) < v.vigenciaInicio ? v.vigenciaInicio : diaAnterior(corpo.vigenciaInicio) }).write());
      }
      corpo.vigenciaFim ??= null;
    }

    if (req.method === 'POST') {
      if (colecao === 'animais') {
        corpo.prontuario ||= `LDA-P-${pad(proximo(db.animais, (a) => Number(String(a.prontuario).split('-').pop())), 6)}`;
        corpo.cadastro ||= hojeIso();
      }
      if (colecao === 'atendimentos' && !corpo.numero) {
        const ano = String(corpo.data).slice(0, 4);
        corpo.numero = `LDA-${ano}-${pad(proximo(db.atendimentos.filter((a) => a.numero.startsWith(`LDA-${ano}-`)), (a) => Number(a.numero.split('-').pop())), 6)}`;
      }
    }
    next();
  });

  // ---- integridade na exclusão ----
  server.delete(/^\/responsaveis\/(\d+)$/, (req, res, next) => {
    const id = Number(req.params[0]);
    const n = estado().animais.filter((a) => a.responsavelId === id || (a.outrosResponsaveis ?? []).some((o) => o.responsavelId === id)).length;
    if (n) return recusar(res, 409, `Este responsável tem ${n} ${n === 1 ? 'paciente cadastrado' : 'pacientes cadastrados'}. Exclua ou transfira os pacientes antes.`);
    next();
  });

  server.delete(/^\/animais\/(\d+)$/, (req, res, next) => {
    const id = Number(req.params[0]);
    const db = estado();
    const registros = DEPENDENTES_DO_ANIMAL.reduce((s, c) => s + db[c].filter((x) => x.animalId === id).length, 0);
    if (registros) return recusar(res, 409, `Este paciente tem ${registros} ${registros === 1 ? 'registro' : 'registros'} no prontuário. Exclua os registros da ficha antes de excluir o paciente.`);
    AUXILIARES_DO_ANIMAL.forEach((c) => router.db.get(c).remove({ animalId: id }).write());
    next();
  });

  // histórico de RT/ART não se apaga: encerra-se a vigência
  server.delete(/^\/responsaveisTecnicos\/\d+$/, (req, res) => recusar(res, 409, 'O histórico de responsável técnico não é apagado. Encerre a vigência para substituí-lo.'));
}

module.exports = { registrar };
