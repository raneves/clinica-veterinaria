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
  /** Data e hora do bloqueio por tentativas de login; `null` = não bloqueado. Só o administrador desbloqueia. */
  bloqueadoEm: string | null;
  perfis: PerfilNaClinica[]; crmv: CrmvUsuario | null; vinculoAluno: VinculoAluno | null;
  /** Foto (opcional): id do arquivo na API; aparece na barra superior. */
  fotoId: string | null;
  /** Primeiro perfil (para exibição rápida). */
  perfil: Perfil | null;
}
/** Dados enviados ao criar ou alterar. `senha` é obrigatória na criação; na alteração, só se for trocar. */
export interface NovoUsuario {
  nome: string; login: string; email: string; cpf: string; senha?: string;
  perfis: PerfilNaClinica[]; crmv: CrmvUsuario | null; vinculoAluno: VinculoAluno | null; fotoId: string | null;
}
export interface Turma { id: number; clinicaId: string; codigo: string; periodoLetivo: string; }
export interface OpcoesUsuario { perfis: { valor: Perfil; rotulo: string }[]; situacoesCrmv: string[]; ufs: string[]; }

/** Perfis que exigem registro no CRMV. */
export const PERFIS_COM_CRMV: Perfil[] = ['professor', 'rt'];

/** Dados da própria conta (GET /minha-conta). O usuário só altera contato, endereço e senha; login, CPF e perfis são do administrador. */
export interface MinhaConta {
  id: number; nome: string; login: string; email: string; cpf: string;
  telefone: string; cep: string; logradouro: string; numero: string; complemento: string; bairro: string; municipio: string; uf: string;
  perfis: PerfilNaClinica[]; crmv: CrmvUsuario | null; vinculoAluno: VinculoAluno | null; fotoId: string | null;
}
export type DadosMinhaConta = Pick<MinhaConta, 'nome' | 'email' | 'telefone' | 'cep' | 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'municipio' | 'uf'>;
