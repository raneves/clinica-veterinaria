// Atendimento clínico completo (RF-04 a RF-28). A API monta o número, a data e hora, a situação e o histórico.
import { Animal, DataIso, Exame, Responsavel, StatusAtendimento } from './clinica.models';

export type TipoAtendimento = 'Primeira consulta' | 'Retorno' | 'Nova consulta';
export type Secao = 'abertura' | 'peso' | 'anamnese' | 'exame' | 'raciocinio' | 'procedimentos' | 'prescricao' | 'retorno' | 'anexos' | 'geral';

export interface PessoaRef { id: number | null; nome: string; crmv?: string | null; }
export interface Equipe { alunos: PessoaRef[]; professores: PessoaRef[]; }

/** RF-08 A a D. Todos os campos são obrigatórios (vale "nega" ou "não"). */
export interface ItemDataProduto { produto: string; data: DataIso; }
export interface Anamnese {
  queixa?: { tempoEvolucao: string; tipoEvolucao: string; tratamentoPrevio: string; respostaTratamento: string };
  manejo?: {
    comportamento: string; alimentacao: string; alimentacaoDetalhe?: string; ambiente: string; acessoRua: string;
    vacinacao: { situacao: string; itens: ItemDataProduto[] }; vermifugacao: { situacao: string; itens: ItemDataProduto[] };
  };
  saude?: { doencasAnteriores: string; medicacaoContinua: string; demaisQueixas: string };
  sistemas?: Record<string, { situacao: 'Nega' | 'Sim' | ''; descricao: string }>;
}

/** RF-11 e RF-12. */
export interface NaoAvaliado { motivo: string; justificativa?: string; }
export const NAO_AVALIADO = 'Não foi possível avaliar';
export interface ExameFisico {
  parametros?: Record<string, string>;
  /** Parâmetros marcados como "não foi possível avaliar", com o motivo (RF-12). */
  naoAvaliado?: Record<string, NaoAvaliado>;
  /** "Não avaliado": `motivo` e, no `descricao`, a justificativa (RF-11). */
  sistemas?: Record<string, { situacao: 'Normal' | 'Alterado' | 'Não avaliado' | ''; descricao: string; motivo?: string }>;
}

/** RF-13: cada problema liga-se a seus diferenciais e ao plano diagnóstico e terapêutico. */
export interface Problema { descricao: string; diferenciais: string[]; planoDiagnostico: string; exames: string[]; planoTerapeutico: string; }
/** RF-14. */
export interface DiagnosticoPrincipal { diagnosticoId?: number | null; nome?: string; suspeita?: string; prognostico?: string; }

/** RF-15. */
export type TipoProcedimento = 'medicamento' | 'coleta' | 'ferida';
export interface Procedimento {
  tipo: TipoProcedimento; descricao?: string;
  medicamento?: string; principioAtivo?: string; dose?: string; volume?: string; via?: string;
  material?: string; forma?: string; local?: string;
  localizacao?: string; manejo?: string; materiais?: string;
}

/** RF-24, RF-25 e RF-26. */
export interface EfeitoTratamento { medicamento: string; descricao: string; gravidade: string; }
export interface RegistroRetorno {
  realizado?: boolean; adesao?: string; motivoAdesao?: string;
  efeitos?: { houve: boolean | null; itens: EfeitoTratamento[]; ajustePrescricao?: boolean };
  evolucao?: string; desfecho?: string;
}

export interface Comentario { id: number; secao: Secao; texto: string; autor: PessoaRef; dataHora: string; resolvido: boolean; }
export interface Adendo { id: number; secao: Secao; texto: string; autor: PessoaRef; dataHora: string; }
export interface EventoHistorico { acao: string; dataHora: string; usuario: PessoaRef; detalhe: string | null; }

export interface SinaisVitais { fc?: number | null; fr?: number | null; temp?: number | null; tpc?: number | null; naoAvaliado?: Record<string, NaoAvaliado>; }

export interface AtendimentoClinico {
  id: number; animalId: number; clinicaId: string; numero: string; data: DataIso; dataHora: string;
  tipo: TipoAtendimento; atendimentoOrigemId: number | null; status: StatusAtendimento;
  queixaPrincipal: string; equipe: Equipe; aluno: string; professor: string; diagnostico: string;
  pesoKg: number | null; escoreCorporal: number | null;
  anamnese: Anamnese; sinaisVitais: SinaisVitais; exameFisico: ExameFisico;
  raciocinio: { problemas: Problema[] }; diagnosticoPrincipal: DiagnosticoPrincipal; procedimentos: Procedimento[];
  retorno: RegistroRetorno | null; retornoPrevisto: DataIso | null;
  comentarios: Comentario[]; adendos: Adendo[]; historico: EventoHistorico[];
  validadoPor?: PessoaRef | null; validadoEm?: string | null;
  /** RF-29: TCLE do atendimento. */
  tcle?: Tcle | null;
  /** RF-31: potencial para relato de caso. */
  relatoCaso?: { marcado: boolean; justificativa: string; por: PessoaRef; em: string } | null;
  /** RF-53: como o retorno foi programado. */
  retornoProgramado?: { tipo: 'data' | 'previsao' | 'dispensa'; data?: string; dias?: number; justificativa?: string; definidoPor: PessoaRef; em: string } | null;
}
export interface Tcle {
  assinado: boolean; data: DataIso; versaoTermo: string; arquivoId: string; arquivoNome: string;
  responsavel: { id: number; nome: string } | null; registradoPor: PessoaRef; registradoEm: string;
}

export interface Pesagem {
  id: number; atendimentoId: number; animalId: number; data: DataIso; dataHora: string;
  pesoKg: number; escoreCorporal: number | null; registradoPor: PessoaRef;
}

/** RF-16: item da prescrição. `dose` e `receita` continuam preenchidos para a ficha do animal. */
export interface ItemPrescricao {
  id: number; animalId: number; atendimentoId: number; data: DataIso; medicamentoId: number | null;
  medicamento: string; principioAtivo: string; apresentacao: string; concentracao: number; unidadeConcentracao: string;
  doseValor: number; doseUnidade: string; volume: number | null; volumeEditado: boolean; via: string; frequencia: string;
  duracao: string; quantidadeTotal: string; observacao?: string; controleEspecial: boolean; receita: string; dose: string;
  situacao: 'Rascunho' | 'Assinada'; redigidoPor: PessoaRef; redigidoPorAluno: boolean;
  assinadoPor: PessoaRef | null; assinadoEm: string | null; cienciaRascunhoAluno: boolean; desfecho: string;
}
export type NovoItemPrescricao = Partial<ItemPrescricao> & { atendimentoId: number; assinar?: boolean; ciente?: boolean };

export interface ReceituarioResumo { id: number; tipo: 'Simples' | 'Controle especial'; emitidoEm: string; prescritor: PessoaRef; vias: string[]; }
export interface Receituario extends ReceituarioResumo {
  atendimentoId: number; numeroAtendimento: string;
  clinica: { nome: string; ies: string; endereco: string; cidade: string; uf: string; telefone: string; cnpj: string; logoId?: string | null; rt: PessoaRef | null };
  paciente: { nome: string; prontuario: string; especie: string; raca: string; sexo: string; nascimento: DataIso; pesoKg: number | null };
  responsavel: { nome: string; cpf: string; telefone: string; endereco: string; municipio: string; uf: string };
  itens: ItemPrescricao[];
}

export interface ClinicaCadastro {
  id: string; sigla: string; nome: string; ies: string; logradouro: string; cidade: string; uf: string;
  telefone: string; cnpj: string; endereco: string; ativo: boolean;
  /** Logomarca (RF-41): id do arquivo na API; sai no cabeçalho das receitas. */
  logoId?: string | null;
}

/** Tudo o que a tela do atendimento precisa (GET /atendimentos/numero/:numero). */
export interface AtendimentoCompleto {
  atendimento: AtendimentoClinico; animal: Animal; responsavel: Responsavel; clinica: ClinicaCadastro | null;
  pesagens: Pesagem[]; prescricoes: ItemPrescricao[]; receituarios: ReceituarioResumo[];
  origem: { atendimento: { id: number; numero: string; data: DataIso; tipo: string; diagnostico: string; retornoPrevisto: DataIso | null };
    ultimoPeso: Pesagem | null; prescricoes: ItemPrescricao[] } | null;
  retornos: { id: number; numero: string; data: DataIso; status: StatusAtendimento }[];
  /** Exames pedidos ou trazidos neste atendimento, com os resultados anexados (RF-50). */
  exames: Exame[];
  secoes: Record<Secao, string>;
}

export interface Pendencia { secao: Secao; texto: string; }

export interface AtendimentoAnterior {
  id: number; numero: string; data: DataIso; tipo: string; diagnostico: string; status: StatusAtendimento;
  dias: number; elegivel: boolean; ultimoPesoKg: number | null;
}

/** RF-04 e RF-23: resumo mostrado ao abrir o atendimento (GET /animais/:id/resumo-abertura). */
export interface ResumoAbertura {
  total: number; retornoDiasMaximo: number; sugestao: TipoAtendimento; primeiro: { data: DataIso; dias: number } | null;
  ultimos: { id: number; numero: string; data: DataIso; tipo: string; diagnostico: string; status: StatusAtendimento; dias: number }[];
}

export interface NovoAtendimentoClinico {
  animalId: number; clinicaId: string; tipo: TipoAtendimento; atendimentoOrigemId?: number | null; queixaPrincipal: string;
  equipe: { alunos: number[]; professores: number[] }; origemResponsavel?: string; origemOutro?: string;
}

export interface OpcoesEquipe { alunos: PessoaRef[]; professores: PessoaRef[]; }

export type SituacaoRetorno = 'Previsto' | 'Hoje' | 'Não realizado' | 'Realizado';
export interface RetornoPrevisto {
  atendimentoId: number; numero: string; dataAtendimento: DataIso; retornoPrevisto: DataIso; situacao: SituacaoRetorno;
  diasAtraso: number; diagnostico: string; retornoNumero: string | null; animalId: number; animal: string; especie: string;
  responsavel: string; telefone: string; telefone2: string; clinicaId: string;
}

export interface Notificacao { id: number; usuarioId: number; texto: string; link: string; criadaEm: string; lida: boolean; }

/** Catálogos (RF-17 e RF-42). */
export interface Medicamento {
  id: number; nomeComercial: string; principioAtivo: string; classeTerapeutica: string; apresentacao: string;
  concentracao: number; unidadeConcentracao: string; controleEspecial: boolean; ativo: boolean;
}
export interface ItemLista {
  id: number; nome: string; ativo: boolean; categoria?: string; especieId?: number; codigo?: string; exigeDescricao?: boolean; ordem?: number;
  /** Pelagem (RF-49): raças em que a pelagem existe; vazio = todas. */
  racaIds?: number[];
}
export interface FaixaReferencia {
  id: number; especieId: number; parametroId: number; minimo: number; maximo: number; vigenteDesde: DataIso; vigenteAte: DataIso | null; fonte: string;
}
export interface ParametroVital { id: number; codigo: string; nome: string; unidade: string; casasDecimais: number; }
export interface RegistroHistoricoLista {
  id: number; colecao: string; registroId: number | string; acao: string; dataHora: string; usuario: PessoaRef;
  antes: Record<string, unknown> | null; depois: Record<string, unknown> | null;
}

/** Listas de apoio do atendimento (GET /dominios, campos novos). */
export interface DominiosClinicos {
  tiposAtendimento: TipoAtendimento[]; tiposEvolucao: string[]; respostasTratamento: string[]; ambientes: string[];
  acessosRua: string[]; alimentacoes: string[]; sistemasAnamnese: string[]; sistemasExame: string[];
  parametrosClinicos: { campo: string; rotulo: string; opcoes: string[] }[]; prognosticos: string[];
  tiposProcedimento: { valor: TipoProcedimento; rotulo: string }[]; materiaisColeta: string[]; formasColeta: string[];
  apresentacoes: string[]; unidadesConcentracao: string[]; unidadesDose: string[]; frequencias: string[]; vias: string[];
  adesoes: string[]; gravidades: string[]; desfechosCaso: string[]; origens: string[]; ufs: string[];
  motivosNaoAvaliado: string[]; vinculosResponsavel: string[]; tabelaEcc: { estado: string; min: number; max: number }[];
  situacoesExame: string[]; situacoesAgenda: string[];
  /** RNF-14: menor e maior valor possível de cada sinal vital. */
  limitesPlausiveis?: Record<string, { min: number; max: number }>;
}
