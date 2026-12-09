// Relatórios e indicadores (RF-32 a RF-38). Agregados, sem dados pessoais de responsáveis.
import { DataIso, StatusAtendimento } from './clinica.models';

/** Filtros comuns. Clínica vazia = todas as clínicas do usuário. */
export interface FiltroRelatorio { clinicaId: string; de: DataIso | ''; ate: DataIso | ''; especieId: number | null; }
export interface FiltroAplicado { clinicaId: string | null; clinicas: string[]; de: DataIso | null; ate: DataIso | null; especieId: number | null; }

export interface ItemContagem { rotulo: string; valor: number; percentual?: number | null; }

/** RF-32 */
export interface RelatorioProducao {
  filtro: FiltroAplicado; total: number; pacientes: number; validados: number;
  porMes: (ItemContagem & { chave: string })[]; porEspecie: ItemContagem[]; porMunicipio: ItemContagem[]; porTipo: ItemContagem[]; porClinica: ItemContagem[];
}
/** RF-33 */
export interface RelatorioClinico {
  filtro: FiltroAplicado; atendimentos: number; comDiagnostico: number; itensPrescritos: number; controleEspecial: number;
  diagnosticos: ItemContagem[]; principiosAtivos: ItemContagem[]; classes: ItemContagem[];
}
/** RF-34 */
export interface RelatorioAcompanhamento {
  filtro: FiltroAplicado; retornosPrevistos: number; retornosRealizados: number; retornosNaoRealizados: number; retornosAguardando: number;
  taxaRetorno: number | null; retornos: number; retornosComAdesao: number; adesao: ItemContagem[]; taxaAdesaoTotal: number | null;
  motivosNaoAdesao: ItemContagem[]; desfechos: ItemContagem[];
}
/** RF-35 */
export interface RelatorioAcademico {
  filtro: FiltroAplicado; casos: number; comTcle: number; semTcle: number; pesquisa: number; ensino: number;
  atendimentosValidadosPesquisa: number; atendimentosValidadosEnsino: number;
  porEspecie: { rotulo: string; casos: number; pesquisa: number; ensino: number }[];
}
/** RF-36 */
export interface RelatorioOrigem {
  filtro: FiltroAplicado; responsaveis: number; porCanal: ItemContagem[]; outros: ItemContagem[];
  porMunicipio: { municipio: string; total: number; canais: Record<string, number> }[];
}
/** RF-38 */
export interface LinhaDocente {
  professorId: number | null; professor: string; crmv: string | null; supervisionados: number; validados: number; pendentes: number;
  devolvidos: number; emAndamento: number; tempoMedioHoras: number | null; validacoesMedidas: number; pendenteMaisAntigoHoras: number | null;
}
export interface RelatorioDocente { filtro: FiltroAplicado; professores: LinhaDocente[]; }
/** RF-37 */
export interface AlunoOpcao { id: number; nome: string; ativo: boolean; }
export interface AtendimentoDoAluno {
  id: number; numero: string; data: DataIso; clinica: string; tipo: string; status: StatusAtendimento;
  paciente: string; especie: string; diagnostico: string; professores: string;
}
export interface RelatorioAluno {
  filtro: FiltroAplicado; aluno: { id: number; nome: string; turma: string | null; semestre: number | null };
  total: number; validados: number; pacientes: number;
  porEspecie: ItemContagem[]; porDiagnostico: ItemContagem[]; porTipo: ItemContagem[]; atendimentos: AtendimentoDoAluno[];
}
