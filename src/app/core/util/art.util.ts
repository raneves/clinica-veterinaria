import { DataIso } from '../models/clinica.models';

export interface StatusArt { texto: string; tom: 'success' | 'warning' | 'danger' | 'neutral'; }

/** Situação da ART pela validade: válida, a vencer (60 dias) ou vencida. */
export function statusArt(validade: DataIso | undefined, hoje = new Date()): StatusArt {
  if (!validade) return { texto: 'Sem validade informada', tom: 'neutral' };
  const dias = Math.ceil((new Date(`${validade}T00:00:00`).getTime() - new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime()) / 86_400_000);
  if (dias < 0) return { texto: 'ART vencida', tom: 'danger' };
  if (dias <= 60) return { texto: `Vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`, tom: 'warning' };
  return { texto: 'ART válida', tom: 'success' };
}
