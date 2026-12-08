import { Atendimento, DataIso, Exame, Ficha, PesagemResumo, Prescricao, TipoEvento, Vacina } from '../../core/models/clinica.models';
import { idadeTexto, mesAno } from '../../core/util/animal.util';

export interface EventoLinhaDoTempo {
  tipo: TipoEvento; data: DataIso; titulo: string; detalhe: string; icone: string; ref?: Atendimento | Prescricao;
}

export interface GraficoPeso {
  W: number; H: number; base: number; linha: string; area: string;
  grade: { v: number; y: number; x1: number; x2: number }[];
  pontos: { x: number; y: number; peso: number; rotulo: string; ultimo: boolean }[];
}

/** Linha da tabela de pesos (RF-09 e RF-27): uma por pesagem, com o atendimento em que foi feita. */
export interface LinhaPeso extends PesagemResumo { numero: string; tipo: string; }

export interface FichaVM extends Ficha {
  idade: string;
  ultimo?: Atendimento;
  ultimoPeso?: LinhaPeso;
  penultimoPeso?: LinhaPeso;
  variacaoPeso: number | null;
  variacaoPesoAbs: number;
  desde: string;
  emAndamento: number;
  eventos: EventoLinhaDoTempo[];
  grafico: GraficoPeso | null;
  pesos: LinhaPeso[];
}

/** Transforma os dados brutos da API em tudo o que a tela precisa (cálculos ficam fora do template). */
export function montarFichaVM(f: Ficha): FichaVM {
  const [ultimo] = f.atendimentos; // API devolve ordenado por data desc
  const porId = new Map(f.atendimentos.map(a => [a.id, a]));
  // histórico de pesagens; atendimentos antigos sem pesagem registrada entram pelo peso do próprio atendimento
  const pesagens: LinhaPeso[] = (f.pesagens ?? []).map(p => ({ ...p, numero: porId.get(p.atendimentoId)?.numero ?? '—', tipo: porId.get(p.atendimentoId)?.tipo ?? '' }));
  const comPesagem = new Set(pesagens.map(p => p.atendimentoId));
  for (const a of f.atendimentos) {
    if (!comPesagem.has(a.id) && typeof a.pesoKg === 'number') {
      pesagens.push({ id: -a.id, atendimentoId: a.id, data: a.data, dataHora: `${a.data}T00:00:00`, pesoKg: a.pesoKg, escoreCorporal: a.escoreCorporal, numero: a.numero, tipo: a.tipo });
    }
  }
  pesagens.sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  const ultimoPeso = pesagens.at(-1), penultimoPeso = pesagens.at(-2);
  const variacaoPeso = ultimoPeso && penultimoPeso ? ultimoPeso.pesoKg - penultimoPeso.pesoKg : null;
  const maisAntigo = f.atendimentos.at(-1);

  return {
    ...f,
    idade: idadeTexto(f.animal),
    ultimo,
    ultimoPeso,
    penultimoPeso,
    variacaoPeso,
    variacaoPesoAbs: Math.abs(variacaoPeso ?? 0),
    desde: maisAntigo ? mesAno(maisAntigo.data) : '—',
    emAndamento: f.atendimentos.filter(a => a.status === 'Em andamento').length,
    eventos: montarEventos(f),
    grafico: montarGrafico(pesagens),
    pesos: [...pesagens].reverse(),
  };
}

function montarEventos(f: Ficha): EventoLinhaDoTempo[] {
  const eventos: EventoLinhaDoTempo[] = [
    ...f.atendimentos.map((a): EventoLinhaDoTempo => ({ tipo: 'atend', data: a.data, titulo: `${a.tipo} · ${a.diagnostico}`, detalhe: `${a.numero} · ${a.aluno || 'sem aluno'} · ${a.professor}`, icone: 'medical_services', ref: a })),
    ...f.prescricoes.map((p): EventoLinhaDoTempo => ({ tipo: 'presc', data: p.data, titulo: p.medicamento, detalhe: `${p.dose} · ${p.via} · ${p.frequencia} · ${p.duracao}`, icone: 'medication', ref: p })),
    ...f.exames.map((e: Exame): EventoLinhaDoTempo => ({ tipo: 'exame', data: e.data, titulo: e.nome, detalhe: e.info, icone: 'science' })),
    ...f.vacinas.map((v: Vacina): EventoLinhaDoTempo => ({ tipo: 'vac', data: v.data, titulo: `Vacina ${v.nome}`, detalhe: v.lote, icone: 'vaccines' })),
  ];
  return eventos.sort((a, b) => b.data.localeCompare(a.data)); // ISO ordena como texto
}

function montarGrafico(pts: LinhaPeso[]): GraficoPeso | null {
  if (pts.length < 2) return null;
  const pesos = pts.map(p => p.pesoKg);
  const min = Math.floor(Math.min(...pesos)) - 1;
  const max = Math.ceil(Math.max(...pesos)) + 1;
  const W = 760, H = 260, L = 48, R = 24, T = 20, B = 40;
  const x = (i: number) => L + (i * (W - L - R)) / (pts.length - 1);
  const y = (v: number) => T + ((max - v) / (max - min)) * (H - T - B);
  const passo = Math.max(1, Math.ceil((max - min) / 8)); // no máximo ~8 linhas de grade
  return {
    W, H, base: H - 14,
    grade: Array.from({ length: Math.floor((max - min) / passo) + 1 }, (_, i) => ({ v: min + i * passo, y: y(min + i * passo), x1: L, x2: W - R })),
    linha: pts.map((p, i) => `${x(i)},${y(p.pesoKg)}`).join(' '),
    area: `M${x(0)},${y(min)} ` + pts.map((p, i) => `L${x(i)},${y(p.pesoKg)}`).join(' ') + ` L${x(pts.length - 1)},${y(min)} Z`,
    pontos: pts.map((p, i) => ({ x: x(i), y: y(p.pesoKg), peso: p.pesoKg, rotulo: mesAno(p.data), ultimo: i === pts.length - 1 })),
  };
}
