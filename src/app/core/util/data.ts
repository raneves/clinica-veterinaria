/** Dia de hoje (AAAA-MM-DD) no fuso do navegador. `toISOString()` daria o dia em UTC, que no Brasil vira amanhã a partir das 21h. */
export function hojeIso(agora = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}
