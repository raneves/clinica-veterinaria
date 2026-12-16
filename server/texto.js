// Normalização de texto para buscas e comparações: minúsculas e sem acentos.
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const semAcentoTrim = (s) => semAcento(String(s ?? '').trim());

module.exports = { semAcento, semAcentoTrim };
