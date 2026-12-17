/** Os 7 perfis do RF-40 (v1.1 inclui o responsável técnico). */
export type Perfil = 'recepcao' | 'aluno' | 'professor' | 'coord' | 'pesquisador' | 'rt' | 'admin';
export type Situacao = 'rasc' | 'rev' | 'dev' | 'val' | 'esp' | 'late';

export interface PerfilInfo { id: Perfil; nome: string; papel: string; }
/** `rota`/`params` opcionais: se a API mandar, o cartão vira link para lá (senão vale o mapa de inicio.component.ts). */
export interface Indicador { id: number; perfil: Perfil; ordem: number; valor: string; rotulo: string; icone: string; alerta?: boolean; rota?: string; params?: Record<string, string>; }
export interface Barra { id: number; rotulo: string; valor: number; }
export interface RevisaoProfessor { id: number; professor: string; pendentes: number; validadosMes: number; tempoMedio: string; }

/** Linhas como vêm da API (referenciam o animal por id). */
export interface AgendaHojeRow { id: number; hora: string; animalId: number; tipo: string; situacao: Situacao; aluno: string; }
export interface RetornoRow { id: number; animalId: number; atrasoDias: number; horario: string | null; }
export interface FilaRevisaoRow { id: number; animalId: number; aluno: string; enviadoHaMin: number; oQueRevisar: string; }
export interface MeuAtendimentoRow { id: number; animalId: number; numero: string; detalhe: string; situacao: Situacao; acao?: string; icone: string; }

/** Visões prontas para o template. */
export interface AtendimentoDia { hora: string; animal: string; especie: string; responsavel: string; tipo: string; situacao: Situacao; aluno: string; }
export interface Retorno { animalId: number; animal: string; responsavel: string; telefone: string; quando: string; atrasado: boolean; }
/** `numero`: atendimento em revisão do animal (o botão Revisar abre direto nele). */
export interface ItemRevisao { animalId: number; animal: string; especie: string; aluno: string; enviado: string; oQueRevisar: string; numero?: string; }
export interface MeuAtendimento { animalId: number; animal: string; numero: string; detalhe: string; situacao: Situacao; acao?: string; icone: string; }

export interface RtResumo { nome: string; crmv: string; artNumero: string; artValidade?: string; vigenciaInicio: string; }

export interface InicioDados {
  saudacao: PerfilInfo;
  indicadores: Indicador[];
  atendimentosHoje: AtendimentoDia[];
  emAndamento: AtendimentoDia[];
  retornos: Retorno[];
  retornosHoje: Retorno[];
  filaRevisao: ItemRevisao[];
  meusAtendimentos: MeuAtendimento[];
  continuar: MeuAtendimento | null;
  portfolio: Barra[];
  especiesMes: Barra[];
  revisoesProfessor: RevisaoProfessor[];
  rt: RtResumo | null;
}
