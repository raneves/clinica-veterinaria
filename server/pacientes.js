// Rotas de consulta que o json-server puro não faz: busca de paciente (sem acento) e atendidos recentemente.
const { semAcento: norm } = require('./texto');
const digitos = (s) => String(s ?? '').replace(/\D/g, '');
const ESCOPOS = ['all', 'responsavel', 'pet', 'tel', 'cpf'];

function ultimoAtendimento(atendimentos, animalId) {
  const lista = atendimentos
    .filter((a) => a.animalId === animalId)
    .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
  return lista[0] ? { data: lista[0].data, status: lista[0].status } : null;
}

function registrar(server, router) {
  server.get('/pacientes/busca', (req, res) => {
    const { responsaveis, animais, atendimentos } = router.db.getState();
    const q = String(req.query.q ?? '').trim();
    const escopo = ESCOPOS.includes(req.query.escopo) ? req.query.escopo : 'all';
    if (q.length < 2) return res.json([]);

    const nt = norm(q);
    const dt = digitos(q);
    const resultados = responsaveis.flatMap((r) => {
      const doResponsavel = animais.filter((a) => a.responsavelId === r.id);
      // RF-03 e RF-54: quem não é o principal também acha o animal, com o vínculo indicado
      const vinculados = animais.flatMap((a) => { const o = (a.outrosResponsaveis ?? []).find((x) => x.responsavelId === r.id); return o ? [{ ...a, vinculo: o.vinculo }] : []; });
      const porNome = (escopo === 'all' || escopo === 'responsavel') && norm(r.nome).includes(nt);
      const porTel = (escopo === 'all' || escopo === 'tel') && dt.length >= 4 && digitos(r.telefone).includes(dt);
      const porCpf = (escopo === 'all' || escopo === 'cpf') && dt.length >= 4 && digitos(r.cpf).includes(dt);
      const porAnimal = doResponsavel.filter((a) => (escopo === 'all' || escopo === 'pet') && norm(a.nome).includes(nt));
      if (!porNome && !porTel && !porCpf && !porAnimal.length) return [];

      const lista = (porNome || porTel || porCpf ? [...doResponsavel, ...vinculados] : porAnimal).map((a) => ({ ...a, ultimoAtendimento: ultimoAtendimento(atendimentos, a.id) }));
      const datas = doResponsavel.map((a) => ultimoAtendimento(atendimentos, a.id)?.data).filter(Boolean).sort();
      const duplicadoCom = responsaveis
        .filter((o) => o.id !== r.id && digitos(o.telefone) === digitos(r.telefone))
        .map((o) => ({ id: o.id, nome: o.nome }));
      const { id, nome, telefone, cpf, municipio, uf } = r; // não expõe endereço na listagem
      return [{ responsavel: { id, nome, telefone, cpf, municipio, uf }, animais: lista, duplicadoCom, ultimoAtendimento: datas.at(-1) ?? null }];
    });
    res.json(resultados);
  });

  server.get('/pacientes/recentes', (req, res) => {
    const { animais, atendimentos } = router.db.getState();
    const vistos = new Set();
    const nomes = [];
    for (const a of [...atendimentos].sort((x, y) => y.data.localeCompare(x.data) || y.id - x.id)) {
      if (vistos.has(a.animalId)) continue;
      vistos.add(a.animalId);
      const animal = animais.find((x) => x.id === a.animalId);
      if (animal) nomes.push(animal.nome);
      if (nomes.length === 5) break;
    }
    res.json(nomes);
  });
}

module.exports = { registrar };
