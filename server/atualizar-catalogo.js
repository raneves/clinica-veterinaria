// RNF-18: atualiza o catálogo de medicamentos a partir de um CSV, sem mexer em código.
// Uso: node server/atualizar-catalogo.js caminho/do/arquivo.csv   (a API precisa estar no ar; usa o login de administrador)
const fs = require('fs');
const [arquivo] = process.argv.slice(2);
if (!arquivo) { console.error('Informe o CSV: node server/atualizar-catalogo.js arquivo.csv'); process.exit(1); }
const base = process.env.API || 'http://localhost:3000';
const senha = process.env.ADMIN_SENHA || '123456';
(async () => {
  const login = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'administrador', senha }) }).then(r => r.json());
  const r = await fetch(`${base}/catalogo/atualizar`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}`, 'X-Clinica': 'lda' }, body: JSON.stringify({ csv: fs.readFileSync(arquivo, 'utf8'), origem: `CLI ${arquivo}` }) });
  console.log(r.status, await r.json());
})().catch(e => { console.error(e.message); process.exit(1); });
