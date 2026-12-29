import { Animal, DataIso, StatusAtendimento } from './clinica.models';

export type Escopo = 'all' | 'responsavel' | 'pet' | 'tel' | 'cpf';
export interface UltimoAtendimento { data: DataIso; status: StatusAtendimento; }
/** `vinculo`: preenchido quando o responsável do resultado não é o principal do animal (RF-54). */
export interface AnimalBusca extends Animal { ultimoAtendimento: UltimoAtendimento | null; vinculo?: string; }
export interface ResponsavelBusca { id: number; nome: string; telefone: string; cpf: string; municipio: string; uf: string; }
export interface ResultadoBusca {
  responsavel: ResponsavelBusca; animais: AnimalBusca[]; duplicadoCom: { id: number; nome: string }[]; ultimoAtendimento: DataIso | null;
}
export interface ResponsavelExistente { id: number; nome: string; telefone: string; cpf: string; municipio: string; animais: string[]; }
