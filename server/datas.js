// Datas do calendário no fuso do servidor. `toISOString()` devolve o dia em UTC: no Brasil, a partir das 21h, já seria o dia seguinte.
const pad = (n) => String(n).padStart(2, '0');
/** Dia local (AAAA-MM-DD) de uma data ou de um carimbo ISO. */
const diaLocal = (d) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const hojeIso = () => diaLocal(new Date());

module.exports = { diaLocal, hojeIso };
