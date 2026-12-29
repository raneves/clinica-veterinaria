import { Perfil } from '../models/inicio.models';

/** Quem acessa prontuário e dados do responsável (RNF-04). Coordenação e pesquisador trabalham só com indicadores e base anonimizada. */
const PRONTUARIO = ['recepcao', 'aluno', 'professor', 'rt', 'admin'] as const satisfies readonly Perfil[];

/**
 * Quem pode abrir cada tela.
 * - Rotas com `perfilGuard` (app.routes.ts) leem daqui: mudou aqui, muda a proteção da rota.
 * - `/meus-atendimentos` aparece no menu só para o aluno; a rota abre para quem acessa prontuário (no modo demonstração outros perfis a abrem).
 * - A API confere de novo cada recurso (`server/permissoes.js`): mudou um, confira o outro.
 * Tela fora deste mapa é aberta a todos os perfis logados.
 */
export const ACESSO = {
  '/responsavel-tecnico': ['rt', 'admin', 'coord'],
  '/usuarios': ['admin'],
  '/medicamentos': ['admin'],
  '/clinicas': ['admin'],
  '/responsaveis': PRONTUARIO,
  '/animais': PRONTUARIO,
  '/pacientes': PRONTUARIO,
  '/ficha-animal': PRONTUARIO,
  '/receituarios': PRONTUARIO,
  '/administracao/unificar': PRONTUARIO,
  '/agenda': ['recepcao', 'professor', 'admin', 'rt'],
  '/pesquisa': ['professor', 'rt', 'coord', 'pesquisador', 'admin'],
  '/auditoria': ['admin'],
  '/avisos': ['admin'],
  '/listas': ['admin', 'professor', 'rt'],
  '/portfolio': ['aluno', 'coord', 'professor', 'rt', 'admin'],
  '/indicadores': ['coord', 'pesquisador', 'rt', 'admin'],
  '/gestao-docente': ['coord', 'rt', 'admin'],
  // antes de '/atendimentos': `podeAcessar` usa a primeira entrada que casa com o caminho
  '/atendimentos/novo': ['recepcao', 'aluno', 'professor', 'admin'],
  '/atendimentos': ['recepcao', 'professor', 'admin'],
  '/meus-atendimentos': ['aluno'], // menu; a rota usa os perfis de '/ficha-animal'
  '/revisao': ['professor', 'admin'],
  '/retornos': ['recepcao', 'professor', 'admin'],
} as const satisfies Record<string, readonly Perfil[]>;

export type RotaRestrita = keyof typeof ACESSO;

/** Perfis da rota, para `perfilGuard(...perfisDe('/usuarios'))`. */
export const perfisDe = (rota: RotaRestrita): Perfil[] => [...ACESSO[rota]];

/** O perfil abre um atendimento ou a ficha de um paciente? (links em relatórios e na pesquisa) */
export const podeVerProntuario = (perfil: Perfil | null | undefined): boolean => podeAcessar(perfil, '/ficha-animal');

/** O perfil pode abrir a rota? Considera só o caminho (sem parâmetros) e o primeiro trecho para subtelas (/usuarios/novo). */
export function podeAcessar(perfil: Perfil | null | undefined, rota: string): boolean {
  if (!perfil) return false;
  const caminho = rota.split('?')[0];
  const chave = (Object.keys(ACESSO) as RotaRestrita[]).find(r => caminho === r || caminho.startsWith(r + '/'));
  return !chave || (ACESSO[chave] as readonly Perfil[]).includes(perfil);
}

/** Lista de atendimentos que o perfil abre pelo menu (o aluno vê só os seus); `null` se ele não tem nenhuma. */
export function listaDeAtendimentos(perfil: Perfil | null | undefined): string | null {
  return ['/atendimentos', '/meus-atendimentos'].find(r => podeAcessar(perfil, r)) ?? null;
}

/** Link de um cartão de indicador: rota e filtros opcionais. */
export interface LinkCartao { rota: string; params?: Record<string, string>; }
