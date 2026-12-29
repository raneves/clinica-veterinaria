/** Data no formato ISO `yyyy-MM-dd` (como vem da API). */
export type DataIso = string;

export type StatusAtendimento = 'Em andamento' | 'Em revisão' | 'Devolvido' | 'Validado';
export type TipoEvento = 'atend' | 'presc' | 'exame' | 'vac';

/** Responsável (tutor) pelo paciente · RF-01. Telefone, CPF, CNPJ e CEP trafegam só com dígitos. */
export interface Responsavel {
  id: number; nome: string; cpf: string; cnpj?: string; dataNascimento: DataIso;
  telefone: string; telefone2?: string; cep?: string; logradouro?: string; numero?: string; complemento?: string;
  bairro?: string; municipio: string; uf: string; origem?: string; origemOutro?: string; ativo?: boolean;
  /** Foto da pessoa (opcional): id do arquivo na API. */
  fotoId?: string | null;
  /** RF-61: aceite para receber avisos por WhatsApp (e quando decidiu). */
  avisosWhatsapp?: { aceita: boolean; data: string | null };
}
export type NovoResponsavel = Omit<Responsavel, 'id'>;

/** `tcle` só é verdadeiro com o termo anexado num atendimento (RF-29); `tcleDeclarado`: marcação antiga, sem arquivo. */
export interface Consentimento { tcle: boolean; pesquisa: boolean; ensino: boolean; tcleDeclarado?: boolean; }

export type SexoAnimal = 'M' | 'F';

/**
 * Paciente (animal) · RF-02. Espécie e raça vêm de listas; `especie` e `raca` são os nomes (preenchidos pela API).
 * `prontuario` e `cadastro` também são gerados pela API na criação.
 */
export interface Animal {
  id: number; responsavelId: number; nome: string; prontuario: string; cadastro: DataIso;
  especieId: number; especie: string; especieDescricao: string; racaId: number | null; raca: string;
  sexo: SexoAnimal; castrado: boolean; nascimento: DataIso; nascimentoEstimado: boolean;
  pelagem: string; consentimento: Consentimento; proximoRetorno: DataIso | null;
  /** Foto do animal (opcional): id do arquivo na API. */
  fotoId?: string | null;
  /** RF-54: outros responsáveis (o principal fica em `responsavelId`); a API mantém estes campos. */
  outrosResponsaveis?: { responsavelId: number; vinculo: string }[];
}
export type NovoAnimal = Omit<Animal, 'id' | 'prontuario' | 'cadastro' | 'especie' | 'raca'> & Partial<Pick<Animal, 'prontuario' | 'cadastro'>>;
export interface AnimalComResponsavel extends Animal { responsavel: Responsavel; }
export type AnimalResumo = Pick<Animal, 'id' | 'nome' | 'especie' | 'especieDescricao'>;

export interface Atendimento {
  id: number; animalId: number; data: DataIso; numero: string; tipo: string;
  diagnostico: string; aluno: string; professor: string; status: StatusAtendimento;
  pesoKg: number | null; escoreCorporal: number | null; sinaisVitais?: SinaisVitaisRegistro;
}
/** Sinais vitais medidos no atendimento (RF-10). */
export interface SinaisVitaisRegistro { fc?: number | null; fr?: number | null; temp?: number | null; tpc?: number | null; }
export type NovoAtendimento = Omit<Atendimento, 'id' | 'numero'> & Partial<Pick<Atendimento, 'numero'>>;
export interface Prescricao {
  id: number; animalId: number; data: DataIso; medicamento: string; principioAtivo: string; dose: string;
  via: string; frequencia: string; duracao: string; receita: string; desfecho: string;
  /** Atendimento da prescrição (RF-16); as antigas não têm. */
  atendimentoId?: number | null;
}
export type NovaPrescricao = Omit<Prescricao, 'id'>;
/** Resultado de exame anexado (RF-50): PDF ou imagem guardados na API. */
export interface AnexoExame { arquivoId: string; nome: string; tipo: string; tamanho: number; enviadoEm: string; enviadoPor: { id: number | null; nome: string } }
export interface Exame {
  id: number; animalId: number; data: DataIso; nome: string; info: string; icone: string; pendente: boolean;
  /** Atendimento em que o exame foi pedido ou trazido (exames antigos não têm). */
  atendimentoId?: number | null; anexos?: AnexoExame[];
  /** RF-55: situação, data da solicitação e validação do pedido do aluno. */
  situacao?: SituacaoExame; dataSolicitacao?: DataIso; motivoCancelamento?: string | null;
  solicitadoPor?: { id: number; nome: string };
  validacao?: { status: 'Pendente' | 'Validada' | 'Recusada' | 'Dispensada'; motivo?: string | null };
}
export type SituacaoExame = 'Solicitado' | 'Realizado' | 'Resultado disponível' | 'Cancelado';
export type NovoExame = Omit<Exame, 'id'>;
export interface Vacina {
  id: number; animalId: number; nome: string; data: DataIso; lote: string; registroEm: DataIso; registroOrigem: string;
}
export type NovaVacina = Omit<Vacina, 'id'>;

/** Pesagem do histórico do animal (RF-09: nunca é apagada). */
export interface PesagemResumo { id: number; atendimentoId: number; data: DataIso; dataHora: string; pesoKg: number; escoreCorporal: number | null; }

/** Dados brutos da ficha, como carregados da API. */
export interface Ficha {
  animal: Animal; responsavel: Responsavel; outrosAnimais: AnimalResumo[];
  atendimentos: Atendimento[]; prescricoes: Prescricao[]; exames: Exame[]; vacinas: Vacina[];
  sinaisVitais: SinaisVitaisDoAnimal; pesagens: PesagemResumo[];
}

/** Listas de apoio dos formulários (GET /dominios). */
export interface Dominios {
  ufs: string[]; origens: string[]; sexos: { valor: string; rotulo: string }[]; tiposAtendimento: string[];
  statusAtendimento: string[]; receitas: string[]; desfechos: string[]; vias: string[]; origensVacina: string[];
  formatosExame: { valor: string; rotulo: string }[];
}

/** Espécie e raça (RF-02 v1.1, listas editáveis do RF-42). */
export interface Especie { id: number; codigo: string; nome: string; exigeDescricao: boolean; ordem: number; ativo: boolean; }
export interface Raca { id: number; especieId: number; nome: string; ativo: boolean; }

/** Classificação de um sinal vital contra a faixa de referência da espécie (RF-42 v1.1). */
export type EstadoSinal = 'NORMAL' | 'ABAIXO' | 'ACIMA' | 'SEM_REFERENCIA';
export interface SinalVital {
  codigo: string; nome: string; unidade: string; casasDecimais: number; valor: number | null;
  estado: EstadoSinal | null; minimo: number | null; maximo: number | null;
}
export interface SinaisVitaisDoAnimal { atendimento: { id: number; numero: string; data: DataIso } | null; itens: SinalVital[]; }

/** Responsável técnico da clínica e sua ART (RF-40 v1.1). */
export interface ResponsavelTecnico {
  id: number; clinicaId: string; usuarioId: number; artNumero: string; artEmissao?: DataIso; artValidade?: DataIso;
  artArquivo?: string; vigenciaInicio: DataIso; vigenciaFim: DataIso | null;
}
export type NovoResponsavelTecnico = Omit<ResponsavelTecnico, 'id'>;
export interface UsuarioResumo {
  id: number; nome: string; login: string; email: string; perfil: string; ativo: boolean;
  crmv: { numero: string; uf: string; situacao: string } | null; fotoId?: string | null;
}
