// Agenda, avisos, auditoria, exportação e demais requisitos da v1.6.
import { DataIso, Responsavel } from './clinica.models';
import { PessoaRef } from './atendimento.models';

export type SituacaoAgenda = 'A agendar' | 'Agendado' | 'Avisado' | 'Confirmado' | 'Remarcar' | 'Compareceu' | 'Faltou' | 'Cancelado';
export type StatusMensagem = 'Na fila' | 'Enviada' | 'Entregue' | 'Lida' | 'Respondida' | 'Falhou';

export interface RespostaMensagem { tipo: 'confirma' | 'outro-horario' | 'cancela' | 'texto'; texto: string | null; em: string; pendente: boolean; novaData?: string | null; novaHora?: string | null; }
export interface Mensagem {
  id: number; agendaId: number; animalId: number; responsavelId: number; telefone: string; canal: string; modelo: string; texto: string; status: StatusMensagem;
  tentativa: number; criadaEm: string; enviadaEm?: string; disparadoPor: PessoaRef; motivoFila?: string; falha?: { motivo: string; em: string }; resposta?: RespostaMensagem; tratada?: boolean;
  responsavel?: string; animal?: string; link?: string;
}
export interface ItemAgenda {
  id: number; clinicaId: string; animalId: number; professorId: number | null; data: DataIso; hora: string | null; duracaoMin: number; tipo: 'Consulta' | 'Retorno';
  situacao: SituacaoAgenda; encaixe: boolean; observacao: string; atendimentoOrigemId: number | null; previsaoDias?: number | null; motivoCancelamento?: string | null;
  remarcacoes: { data: string; hora: string; em: string; por: PessoaRef; motivo: string | null }[];
  animal: string; especie: string; responsavel: string; responsavelId: number | null; telefone: string; aceitaAvisos: boolean; professor: string | null; numeroOrigem: string | null;
  ultimaMensagem: { id: number; status: StatusMensagem; em: string; resposta: RespostaMensagem | null; motivoFalha: string | null } | null;
  respostaPendente?: { mensagemId: number; tipo: string; texto: string | null; novaData: string | null; novaHora: string | null; em: string } | null;
}
export interface NovoItemAgenda { animalId: number; tipo: 'Consulta' | 'Retorno'; data: DataIso; hora?: string | null; professorId?: number | null; observacao?: string; encaixe?: boolean; }
export interface OpcoesAgenda {
  situacoes: SituacaoAgenda[]; tipos: string[]; config: { duracaoMin: number };
  mensagens: { antecedenciaDias: number; horaInicio: string; horaFim: string; tentativas: number };
  professores: { id: number; nome: string }[];
}
export interface ModeloMensagem { id: number; nome: string; texto: string; ativo: boolean; }
export interface ConfigAvisosClinica {
  id: string; nome: string; retornoDiasMaximo: number; agenda: { duracaoMin: number };
  mensagens: { antecedenciaDias: number; horaInicio: string; horaFim: string; tentativas: number; intervaloRetentativaMin: number; automatico: boolean };
}
export interface ConfigAvisos { campos: string[]; provedor: string; clinicas: ConfigAvisosClinica[]; }

export interface EventoAuditoria {
  id: number; dataHora: string; usuario: { id: number; nome: string } | null; perfil: string | null; clinicaId: string | null; acao: string; metodo?: string; rota?: string;
  colecao: string | null; registroId: number | null; numero: string | null; animalId: number | null; animal: string | null; prontuario: string | null;
  mudancas: Record<string, { antes: unknown; depois: unknown }> | null;
}

export interface ResponsaveisDoAnimal {
  principal: Responsavel | null;
  outros: { responsavelId: number; vinculo: string; responsavel: Responsavel | null }[];
  historico: { em: string; por: PessoaRef; anterior: string | null; novo: string; motivo: string | null }[];
  vinculos: string[];
}
export interface ExameAberto { id: number; nome: string; situacao: string; dataSolicitacao: DataIso; atendimentoId: number | null; numero: string | null; validacao: string | null; }
export interface CasoRelato {
  id: number; numero: string; data: DataIso; status: string; clinicaId: string; animalId: number; animal: string; especie: string; diagnostico: string;
  marcado: boolean; justificativa: string | null; marcadoPor: string | null; tcle: boolean; tcleData: string | null; tcleVersao: string | null; tcleArquivoId: string | null; pesquisa: boolean; ensino: boolean;
}
export interface EventoPrescricao { id: number; prescricaoId: number; atendimentoId: number; acao: string; dataHora: string; usuario: PessoaRef; mudancas: Record<string, unknown> | null; }
export interface ResumoCatalogo { id: number; em: string; origem: string; por: PessoaRef; criados: number; atualizados: number; semMudanca: number; ignorados: number; }
