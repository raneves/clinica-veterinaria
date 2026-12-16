// RNF-08: cópia diária de db.json, users.json e auditoria, com retenção de 30 dias.
// Uso: `npm run backup` (agende no cron/Agendador de Tarefas, uma vez por dia). Em produção o banco é o do Spring Boot.
const fs = require('fs');
const path = require('path');

const DIAS = Number(process.env.BACKUP_DIAS || 30);
const destino = path.join(__dirname, 'backups');
const carimbo = new Date().toISOString().slice(0, 10);
const pasta = path.join(destino, carimbo);
fs.mkdirSync(pasta, { recursive: true });
for (const f of ['db.json', 'users.json', 'auditoria.jsonl']) {
  const origem = path.join(__dirname, f);
  if (fs.existsSync(origem)) fs.copyFileSync(origem, path.join(pasta, f));
}
const limite = Date.now() - DIAS * 86_400_000;
for (const d of fs.readdirSync(destino)) {
  const t = Date.parse(d);
  if (/^\d{4}-\d{2}-\d{2}$/.test(d) && t < limite) fs.rmSync(path.join(destino, d), { recursive: true, force: true });
}
console.log(`Backup em ${pasta} (retenção de ${DIAS} dias).`);
