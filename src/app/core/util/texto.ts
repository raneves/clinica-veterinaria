/** Minúsculas e sem acentos: base das buscas e comparações de texto no cliente. */
export const semAcento = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
