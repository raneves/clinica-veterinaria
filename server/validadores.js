// Validações do modelo de dados v1.1 (espelham f_cpf_valido, f_cnpj_valido e o gatilho de maioridade).
const digitos = (s) => String(s ?? '').replace(/\D/g, '');

function cpfValido(valor) {
  const d = digitos(valor);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

function cnpjValido(valor) {
  const d = digitos(valor);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * pesos[i];
    const r = s % 11; return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

/** 18 anos ou mais na data de hoje (data ISO yyyy-MM-dd). */
function maiorDeIdade(iso, hoje = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
  const [a, m, d] = iso.split('-').map(Number);
  const limite = new Date(a + 18, m - 1, d);
  return limite <= new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
}

const telefoneValido = (v) => [10, 11].includes(digitos(v).length);

module.exports = { digitos, cpfValido, cnpjValido, maiorDeIdade, telefoneValido };
