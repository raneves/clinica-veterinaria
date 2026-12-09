// Exportação dos relatórios para Excel (RF-32): CSV com BOM (acentos certos no Excel), separador ";" e vírgula decimal.

export type Celula = string | number | null | undefined;
export interface Planilha { titulo: string; cabecalho: string[]; linhas: Celula[][]; }

const celula = (v: Celula): string => {
  if (v === null || v === undefined) return '';
  const t = typeof v === 'number' ? v.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 2 }) : String(v);
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Gera e baixa o arquivo. Várias tabelas saem no mesmo arquivo, separadas por uma linha em branco. */
export function exportarParaExcel(nomeArquivo: string, planilhas: Planilha[], descricaoFiltro = ''): void {
  const linhas: string[] = [];
  if (descricaoFiltro) linhas.push(celula(descricaoFiltro), '');
  for (const p of planilhas) {
    linhas.push(celula(p.titulo), p.cabecalho.map(celula).join(';'), ...p.linhas.map(l => l.map(celula).join(';')), '');
  }
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nomeArquivo}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "Clínica: todas · Período: 01/05/2027 a 30/06/2027 · Espécie: Cão" para o topo do arquivo e da impressão. */
export function descreverFiltro(f: { clinica: string; de: string; ate: string; especie?: string }): string {
  const br = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '');
  const periodo = f.de || f.ate ? `${br(f.de) || 'início'} a ${br(f.ate) || 'hoje'}` : 'todo o período';
  return [`Clínica: ${f.clinica}`, `Período: ${periodo}`, f.especie ? `Espécie: ${f.especie}` : ''].filter(Boolean).join(' · ');
}
