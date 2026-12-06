import { Perfil } from './inicio.models';

/** Perfil do usuário em uma clínica (RF-40). */
export interface PerfilNaClinica { clinicaId: string; perfil: Perfil; }
/** Registro no conselho (CRMV). Obrigatório para professor e responsável técnico. */
export interface CrmvUsuario { numero: string; uf: string; situacao: string; verificadoEm?: string | null; }
/** Aluno vinculado a turma e semestre do curso (1 a 12). */
export interface VinculoAluno { turmaId: number; semestreCurso: number; }

export interface UsuarioSistema {
  id: number; nome: string; login: string; email: string; cpf: string;
  ativo: boolean; desativadoEm: string | null; motivoDesativacao: string | null;
  perfis: PerfilNaClinica[]; crmv: CrmvUsuario | null; vinculoAluno: VinculoAluno | null;
  /** Primeiro perfil (para exibição rápida). */
  perfil: Perfil | null;
}
/** Dados enviados ao criar ou alterar. `senha` é obrigatória na criação; na alteração, só se for trocar. */
export interface NovoUsuario {
  nome: string; login: string; email: string; cpf: string; senha?: string;
  perfis: PerfilNaClinica[]; crmv: CrmvUsuario | null; vinculoAluno: VinculoAluno | null;
}
export interface Turma { id: number; clinicaId: string; codigo: string; periodoLetivo: string; }
export interface OpcoesUsuario { perfis: { valor: Perfil; rotulo: string }[]; situacoesCrmv: string[]; ufs: string[]; }

/** Perfis que exigem registro no CRMV. */
export const PERFIS_COM_CRMV: Perfil[] = ['professor', 'rt'];
