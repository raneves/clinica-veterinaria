// Emergência: libera um usuário bloqueado por tentativas de login quando não há outro administrador para desbloquear pela tela.
// Uso, com a API PARADA (ela guarda os usuários na memória): `npm run desbloquear -- login-do-usuario`
const fs = require('node:fs');
const path = require('node:path');

const ARQUIVO = path.join(__dirname, 'users.json');
const chave = String(process.argv[2] ?? '').trim().toLowerCase();
const usuarios = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
const u = chave && usuarios.find((x) => [x.login, x.email].some((v) => String(v ?? '').toLowerCase() === chave));

if (!u) {
  console.error(chave ? `Usuário "${chave}" não encontrado.` : 'Informe o login: npm run desbloquear -- login-do-usuario');
  process.exitCode = 1;
} else if (!u.bloqueadoEm) {
  console.log(`${u.nome} não está bloqueado.`);
} else {
  Object.assign(u, { falhasLogin: 0, bloqueadoEm: null });
  fs.writeFileSync(ARQUIVO, JSON.stringify(usuarios, null, 2) + '\n');
  console.log(`${u.nome} desbloqueado. Inicie a API.`);
}
