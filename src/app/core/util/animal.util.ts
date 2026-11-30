import { Animal, DataIso } from '../models/clinica.models';

export const mesAno = (iso: DataIso): string => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function meses(nascimento: DataIso, hoje: Date): number {
  const n = new Date(`${nascimento}T00:00:00`);
  let m = (hoje.getFullYear() - n.getFullYear()) * 12 + hoje.getMonth() - n.getMonth();
  if (hoje.getDate() < n.getDate()) m--;
  return Math.max(m, 0);
}

/** "6 anos" ou "8 meses". */
export function idadeCurta(a: Pick<Animal, 'nascimento'>, hoje = new Date()): string {
  const m = meses(a.nascimento, hoje);
  const anos = Math.floor(m / 12);
  return anos >= 1 ? `${anos} ${anos === 1 ? 'ano' : 'anos'}` : `${m} ${m === 1 ? 'mês' : 'meses'}`;
}

/** "6 anos (nasc. 03/2021, estimada)". */
export function idadeTexto(a: Animal, hoje = new Date()): string {
  return `${idadeCurta(a, hoje)} (nasc. ${mesAno(a.nascimento)}${a.nascimentoEstimado ? ', estimada' : ''})`;
}

/** Espécie para exibição: a descrição livre quando a espécie é "não convencional" (ex.: Coelho). */
export const nomeEspecie = (a: Pick<Animal, 'especie' | 'especieDescricao'>): string => a.especieDescricao || a.especie;

/** "Macho castrado", "Fêmea". */
export function sexoRotulo(a: Pick<Animal, 'sexo' | 'castrado'>): string {
  const base = a.sexo === 'M' ? 'Macho' : 'Fêmea';
  return a.castrado ? `${base} ${a.sexo === 'M' ? 'castrado' : 'castrada'}` : base;
}

/** "Cão · SRD · macho castrado · 6 anos". */
export function descricaoAnimal(a: Animal): string {
  return [nomeEspecie(a), a.raca, sexoRotulo(a).toLowerCase(), idadeCurta(a)].filter(Boolean).join(' · ');
}

export const iconeAnimal = (a: Pick<Animal, 'especie' | 'especieDescricao'>): string => (/coelho/i.test(a.especieDescricao) ? 'cruelty_free' : 'pets');
