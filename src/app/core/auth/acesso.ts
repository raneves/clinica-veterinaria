import { Perfil } from '../models/inicio.models';

/**
 * Quem pode abrir cada tela.
 * - Rotas com `perfilGuard` (app.routes.ts) leem daqui: mudou aqui, muda a proteção da rota.
 * - As outras entradas seguem o menu lateral: a rota não é bloqueada, mas só esses perfis chegam a ela pela interface.
 * Tela fora deste mapa é aberta a todos os perfis logados.
 */
export const ACESSO = {
  '/responsavel-tecnico': ['rt', 'admin', 'coord'],
  '/usuarios': ['admin'],
  '/medicamentos': ['admin'],
  '/clinicas': ['admin'],
  '/agenda': ['recepcao', 'professor', 'admin', 'coord', 'rt'],
  '/pesquisa': ['professor', 'rt', 'coord', 'pesquisador', 'admin'],
  '/auditoria': ['admin'],
  '/avisos': ['admin'],
  '/listas': ['admin', 'professor', 'rt'],
  '/portfolio': ['aluno', 'coord', 'professor', 'rt', 'admin'],
  '/indicadores': ['coord', 'pesquisador', 'rt', 'admin'],
  '/gestao-docente': ['coord', 'rt', 'admin'],
  // somente pelo menu (sem perfilGuard)
  '/atendimentos': ['recepcao', 'professor', 'admin'],
  '/meus-atendimentos': ['aluno'],
  '/revisao': ['professor', 'admin'],
  '/retornos': ['recepcao', 'professor', 'admin'],
} as const satisfies Record<string, readonly Perfil[]>;

export type RotaRestrita = keyof typeof ACESSO;

/** Perfis da rota, para `perfilGuard(...perfisDe('/usuarios'))`. */
export const perfisDe = (rota: RotaRestrita): Perfil[] => [...ACESSO[rota]];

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
