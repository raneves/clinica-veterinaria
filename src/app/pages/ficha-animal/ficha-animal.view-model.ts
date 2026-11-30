import { Atendimento, DataIso, Exame, Ficha, Prescricao, TipoEvento, Vacina } from '../../core/models/clinica.models';
import { idadeTexto, mesAno } from '../../core/util/animal.util';

export interface EventoLinhaDoTempo {
  tipo: TipoEvento; data: DataIso; titulo: string; detalhe: string; icone: string; ref?: Atendimento | Prescricao;
}

export interface GraficoPeso {
  W: number; H: number; base: number; linha: string; area: string;
  grade: { v: number; y: number; x1: number; x2: number }[];
  pontos: { x: number; y: number; peso: number; rotulo: string; ultimo: boolean }[];
}

export interface FichaVM extends Ficha {
  idade: string;
  ultimo?: Atendimento;
  penultimo?: Atendimento;
  variacaoPeso: number | null;
  variacaoPesoAbs: number;
  desde: string;
  emAndamento: number;
  eventos: EventoLinhaDoTempo[];
  grafico: GraficoPeso | null;
}

/** Transforma os dados brutos da API em tudo o que a tela precisa (cálculos ficam fora do template). */
export function montarFichaVM(f: Ficha): FichaVM {
  const [ultimo, penultimo] = f.atendimentos; // API devolve ordenado por data desc
  const variacaoPeso = ultimo && penultimo ? ultimo.pesoKg - penultimo.pesoKg : null;
  const maisAntigo = f.atendimentos.at(-1);

  return {
    ...f,
    idade: idadeTexto(f.animal),
    ultimo,
    penultimo,
    variacaoPeso,
    variacaoPesoAbs: Math.abs(variacaoPeso ?? 0),
    desde: maisAntigo ? mesAno(maisAntigo.data) : '—',
    emAndamento: f.atendimentos.filter(a => a.status === 'Em andamento').length,
    eventos: montarEventos(f),
    grafico: montarGrafico(f.atendimentos),
  };
}

function montarEventos(f: Ficha): EventoLinhaDoTempo[] {
  const eventos: EventoLinhaDoTempo[] = [
    ...f.atendimentos.map((a): EventoLinhaDoTempo => ({ tipo: 'atend', data: a.data, titulo: `${a.tipo} · ${a.diagnostico}`, detalhe: `${a.numero} · ${a.aluno} · ${a.professor}`, icone: 'medical_services', ref: a })),
    ...f.prescricoes.map((p): EventoLinhaDoTempo => ({ tipo: 'presc', data: p.data, titulo: p.medicamento, detalhe: `${p.dose} · ${p.via} · ${p.frequencia} · ${p.duracao}`, icone: 'medication', ref: p })),
    ...f.exames.map((e: Exame): EventoLinhaDoTempo => ({ tipo: 'exame', data: e.data, titulo: e.nome, detalhe: e.info, icone: 'science' })),
    ...f.vacinas.map((v: Vacina): EventoLinhaDoTempo => ({ tipo: 'vac', data: v.data, titulo: `Vacina ${v.nome}`, detalhe: v.lote, icone: 'vaccines' })),
  ];
  return eventos.sort((a, b) => b.data.localeCompare(a.data)); // ISO ordena como texto
}

function montarGrafico(atendimentos: Atendimento[]): GraficoPeso | null {
  if (atendimentos.length < 2) return null;
  const pts = [...atendimentos].reverse(); // cronológico
  const pesos = pts.map(p => p.pesoKg);
  const min = Math.floor(Math.min(...pesos)) - 1;
  const max = Math.ceil(Math.max(...pesos)) + 1;
  const W = 760, H = 260, L = 48, R = 24, T = 20, B = 40;
  const x = (i: number) => L + (i * (W - L - R)) / (pts.length - 1);
  const y = (v: number) => T + ((max - v) / (max - min)) * (H - T - B);
  return {
    W, H, base: H - 14,
    grade: Array.from({ length: max - min + 1 }, (_, i) => ({ v: min + i, y: y(min + i), x1: L, x2: W - R })),
    linha: pts.map((p, i) => `${x(i)},${y(p.pesoKg)}`).join(' '),
    area: `M${x(0)},${y(min)} ` + pts.map((p, i) => `L${x(i)},${y(p.pesoKg)}`).join(' ') + ` L${x(pts.length - 1)},${y(min)} Z`,
    pontos: pts.map((p, i) => ({ x: x(i), y: y(p.pesoKg), peso: p.pesoKg, rotulo: mesAno(p.data), ultimo: i === pts.length - 1 })),
  };
}
