# Prontuário Veterinário

Angular 22 + Angular Material + json-server (API mock com autenticação). Todos os dados vêm da API.

## Rodar
```bash
npm install
npm run dev      # API (3000) + Angular (4200) juntos
# ou em dois terminais: npm run api  /  npm start
```

## Testes
```bash
npm test -- --watch=false   # Vitest (ng test): marca, login, rodapé, validadores e cálculo de volume
```

## Marca da instituição
O símbolo da Unopar fica em `public/img/marca/unopar-simbolo.png` e é usado no favicon (`src/index.html`), no login e no rodapé
(`shared/marca-instituicao`). Para trocar, substitua o arquivo mantendo o nome.
Requer Node 22.22.3+ (ou 24.15+/26).

## Telas e menu
`/login` (T01) → `/inicio` (T02, por perfil). O menu lateral é montado por perfil (`src/app/app.ts`) e agrupa: **Atendimento** (buscar paciente, abrir atendimento, atendimentos, meus atendimentos, fila de revisão, retornos, ficha do animal), **Cadastros** (responsáveis, pacientes, responsável técnico), **Acompanhamento** (meu portfólio / produção por aluno, indicadores, gestão docente) e **Administração** (usuários, clínicas, catálogo de medicamentos, listas e faixas). O acesso a cada rota é conferido por `perfilGuard` (`core/auth/acesso.ts`) e, na API, por `server/permissoes.js`; o menu só mostra o que o perfil pode abrir. **Minha conta** (menu do usuário): dados pessoais, foto, troca de senha e clínicas/perfis.

| Módulo | Rotas | O que faz |
|---|---|---|
| Responsáveis | `/responsaveis`, `/responsaveis/novo`, `/responsaveis/:id/editar` | CRUD (T04): busca, paginação, duplicidade por telefone, CEP |
| Pacientes | `/animais`, `/animais/novo`, `/animais/:id/editar` | CRUD do animal; prontuário gerado pela API |
| Ficha do animal | `/ficha-animal`, `/ficha-animal/:id` | Prontuário (T06) com CRUD de atendimentos, prescrições, exames e vacinas |
| Responsável técnico | `/responsavel-tecnico` | RT vigente, ART e histórico (rt, admin, coord) |
| Recuperação de senha | `/recuperar-senha`, `/redefinir-senha` | Link de uso único (em desenvolvimento, a API devolve o link) |

Regras de integridade (API): responsável com pacientes e paciente com registros no prontuário não podem ser excluídos.

## Clínica ativa
Quem atua em mais de uma clínica troca de clínica pelo seletor da barra superior, sem novo login. O cliente envia o cabeçalho `X-Clinica` em toda requisição
(`auth.interceptor.ts`); `server/clinica-ativa.js` confere o vínculo (403 se o usuário não atua na clínica), usa só os perfis dele naquela clínica e filtra por
`clinicaId` as listas de atendimentos, agenda, retornos, fila de revisão e meus atendimentos. Responsáveis, pacientes e ficha são compartilhados entre clínicas.

## Login (onde mudar usuário/senha)
`server/users.json` — reinicie a API depois de editar. Entra com **usuário/matrícula ou e-mail**. Senha padrão `123456`:

| usuário | perfil | clínicas | CRMV |
|---|---|---|---|
| admin | professor | 3 | sim |
| recepcao | recepção | 1 | |
| aluno | aluno | 1 | |
| coord | coordenação | 3 | sim |
| rt | responsável técnico | 1 | sim |
| pesquisador | pesquisador | 1 | |
| administrador | administrador | 3 | |

(Mock de desenvolvimento: senha em texto puro, não usar em produção.) Os 7 perfis são os do RF-40 v1.1.

**Regras de login (servidor, `server/server.js`):** 3 tentativas erradas são toleradas e a 4ª bloqueia o usuário até o administrador desbloquear (tela Usuários; se o próprio administrador for bloqueado, pare a API e rode `npm run desbloquear -- login`), sessão que expira após N minutos sem uso
(o token é renovado a cada requisição) e escolha da clínica. Limites e textos da tela de login: `server/db.json` → `config`.
Recuperação de senha: link de uso único; em desenvolvimento a API devolve o link (`config.ambiente`).
Para esconder o seletor "Ver a tela como" na tela inicial: `modoDemo: false` em `src/environments/environment.ts`.

## Modelo de dados v1.1 (Modelo_de_Dados_v1.1)
| Requisito | Onde está |
|---|---|
| RF-01 v1.1 CPF obrigatório, válido, único; CNPJ opcional válido; maior de 18 anos | `server/regras.js` + `server/validadores.js`; formulário `responsavel-form` (`core/util/validadores.ts`) |
| RF-01 telefone/CPF/CNPJ/CEP só dígitos | API normaliza; telas usam máscara e pipes `telefone`, `cpf`, `cnpj` |
| RF-02 v1.1 espécie em lista (5), "não convencional" exige descrição; raça em lista da mesma espécie | coleções `especies` e `racas`; formulário `paciente-form` |
| RF-03 duplicidade por CPF e telefone; busca por CPF | `server/pacientes.js`, tela Buscar paciente |
| RF-40 v1.1 7 perfis, RT médico-veterinário (CRMV ativo) com ART, um RT vigente por clínica | `users.json` (`crmv`), coleção `responsaveisTecnicos`, página `/responsavel-tecnico` |
| RF-42 v1.1 sinal vital normal / abaixo / acima / sem referência | `server/sinais.js` (`GET /animais/:id/sinais-vitais`), cartão na ficha |

**Valores a validar:** as faixas de referência (coleção `faixasReferencia`, cão e gato) são valores provisórios de literatura,
não os da ficha em papel. Substituir pelos aprovados pelo corpo docente. Cavalo, ruminante e não convencional ficam "sem referência".

## Dados (server/db.json)
responsaveis, animais, especies, racas, atendimentos, prescricoes, exames, vacinas · agendaHoje, retornos, filaRevisao, meusAtendimentos,
perfis, indicadores, portfolio, especiesMes, revisoesProfessor · parametrosVitais, faixasReferencia, responsaveisTecnicos · clinicas, config, dominios (listas de apoio).
Datas em ISO (`yyyy-MM-dd`); a tela formata em `dd/MM/yyyy`.
`server/pacientes.js` adiciona `GET /pacientes/busca?q=&escopo=` (sem acento, duplicidade por telefone) e `GET /pacientes/recentes`.
Única chamada externa: ViaCEP (preenche o endereço pelo CEP).

## Estrutura
```
server/                    API do json-server (módulos Node, carregados por server.js):
                           server.js (auth, sessão, rotas gerais) · clinica-ativa.js (X-Clinica) · regras.js + validadores.js (validação/integridade)
                           atendimentos.js · dados-clinicos.js · sinais.js · pacientes.js (busca) · usuarios.js · catalogos.js · relatorios.js
                           permissoes.js (quem lê e altera cada recurso) · captura.js (corpo da resposta para auditoria e históricos)
                           arquivos.js (uploads) · texto.js (normalização de texto) · users.json · db.json
src/styles                 design system na identidade visual Unopar (tokens, tema Material, ajustes do Material, componentes)
src/app/core/api           CrudService (base REST) + services (Responsavel, Animal, prontuário, Ficha, Inicio, Busca, Dominio, Cep)
src/app/core/auth          AuthService (sessão) e acesso.ts (quem abre cada tela: rotas e atalhos)
src/app/core/guards        authGuard, perfilGuard e guards do atendimento
src/app/core/interceptors  authInterceptor (Bearer + logout em 401)
src/app/core/models        tipos do domínio
src/app/core/util          funções puras (máscaras, validadores, texto sem acento, animal, ART, erros HTTP)
src/app/shared             componentes reutilizáveis, um por pasta (avatar, page-header, status-badge, foto-campo, anexos-exame,
                           dialogs/*, relatorios/*), pipes/ e util/ (lista paginada, paginador em português)
src/app/pages              uma pasta por funcionalidade (login, inicio, atendimento, atendimentos, ficha-animal, responsaveis...)

Padrão das pastas: cada componente tem .ts, .html e .css com o mesmo nome. A tela principal fica na raiz da
pasta da funcionalidade; os demais componentes dela (formulários, diálogos, quadros, seções) ficam em subpastas
com o nome do componente. Services, stores e utilitários da funcionalidade ficam na raiz da pasta.
  pages/atendimentos/
    atendimentos.component.{ts,html,css}                tela (busca, lista ou quadro)
    quadro-atendimentos/quadro-atendimentos.component.*  quadro com abas por situação
    cartao-atendimento/cartao-atendimento.component.*    cartão de um atendimento
```

## Fotos, logomarca e resultados de exames (`server/arquivos.js`)
| Requisito | Onde está |
|---|---|
| Foto (opcional) do responsável, do paciente e do usuário; foto do usuário na barra superior (sem foto: imagem padrão) | `shared/foto-campo/foto-campo.component.ts` (campo de formulário), `shared/avatar/avatar.component.ts`, `public/img/*.svg`; usuário troca a própria foto em **Minha conta** |
| RF-41 logomarca da clínica, impressa no receituário | Clínicas › Alterar (campo Logomarca); `atendimento/receituario/receituario.component.ts` |
| RF-49 pelagem por raça (lista sem raça = vale para todas) | Listas e faixas › Pelagens; `paciente-form` mostra só as pelagens da raça; a API confere |
| RF-50 resultados de exames (PDF ou imagem) na abertura ou depois, mesmo com o atendimento validado | diálogo Abrir atendimento, aba **Exames e resultados** do atendimento e aba Exames da ficha |

`POST /arquivos?categoria=foto|logo|exame&nome=` recebe o arquivo binário; a API confere o tipo real (JPG, PNG, WebP e, em exame, PDF) e o tamanho
(foto 3 MB, logomarca 2 MB, exame 10 MB) e grava em `server/uploads/` (fora do Git). `GET /arquivos/:id/conteudo` exige sessão.
A imagem é reduzida no navegador e regravada, o que também remove os metadados da foto (EXIF/GPS).

## Relatórios e indicadores (RF-32 a RF-38, `server/relatorios.js`)
Calculados a partir dos atendimentos, com filtros por clínica, período e espécie. **Indicadores** (coordenação, pesquisador, RT, administrador):
produção clínica, diagnósticos e princípios ativos, taxa de retorno e adesão, casos para pesquisa e ensino (só com TCLE) e origem dos responsáveis,
com exportação para Excel (CSV). **Gestão docente**: supervisionados, validados, pendentes e tempo médio até validar por professor.
**Meu portfólio / Produção por aluno**: o aluno vê só os próprios atendimentos; coordenação e professores escolhem o aluno; exporta em PDF (Imprimir).

## Trocar o json-server pela API real
Todo acesso HTTP passa por `src/app/core/api/*` e usa `environment.apiUrl`. O contrato esperado é REST:
`GET /recurso?q=&_page=&_limit=&_sort=&_order=` (lista; total no cabeçalho `X-Total-Count`), `GET/POST/PUT/DELETE /recurso/:id`,
`POST /auth/login`, `GET /auth/config`, `POST /auth/recuperar-senha`, `POST /auth/redefinir-senha`, `GET /pacientes/busca`, `GET /dominios`.
Se os nomes de parâmetros forem outros, ajuste só `CrudService` (`parametros()` e `listar()`).
Para apontar para o Spring Boot, troque `apiUrl` em `src/environments/environment.ts` (ex.: `http://localhost:8080`) e libere CORS na API para os cabeçalhos
`Authorization`, `Content-Type` e `X-Clinica`, expondo `X-Total-Count` e `X-Token-Renovado` (sessão deslizante). Para ambientes, crie `environment.prod.ts` e use `fileReplacements`.

## Requisitos v1.6 (complemento)

- **Agenda** (`/agenda`): dia/semana, fila "a agendar", avisos por WhatsApp (simulado, com plano B `wa.me`), respostas do responsável.
- **Avisos e agenda** (`/avisos`, admin): antecedência, janela de envio, tentativas, duração da consulta, prazo de retorno por clínica e modelos de mensagem.
- **Auditoria** (`/auditoria`, admin): trilha somente leitura (`server/auditoria.jsonl`) com antes/depois.
- **Pesquisa e relatos** (`/pesquisa`): casos marcados para relato, TCLE, exportação anonimizada (CSV/JSON/dicionário).
- **Atendimento**: "não foi possível avaliar", rascunho automático, retorno programado, aba "Termo e relato", solicitação e validação de exames, orientações ao responsável na receita.
- **Backup** (RNF-08): `npm run backup` (cópia diária, 30 dias). **Catálogo por CSV** (RNF-18): `npm run catalogo -- arquivo.csv`.

## Permissões, auditoria e abertura do atendimento (ajustes de 28/12/2026)

- **Permissões na API** (RNF-04, `server/permissoes.js`): aluno vê os próprios atendimentos e o histórico dos animais que atende (só leitura); recepção, professor e RT, os da clínica ativa; coordenação e pesquisador, só indicadores e base anonimizada. Coleção fora da lista `ESCRITA` não é alterada pela API. Mudou um acesso, ajuste também `core/auth/acesso.ts`.
- **Auditoria** (RNF-05): registra também as leituras (ficha, atendimento, receituário, exame e TCLE) e os valores antes/depois das rotas genéricas do json-server.
- **Prescrição** (RF-16): só dentro do atendimento; a aba Prescrição mostra o histórico (criou, alterou, assinou, excluiu).
- **TCLE** (RF-29): vale só com o termo anexado (aba Termo e relato). Na primeira execução, as marcações antigas sem arquivo viram `tcleDeclarado` e saem da pesquisa até o termo ser anexado.
- **Sinais vitais** (RNF-14): limites do que é possível medir em `db.json` > `dominios.limitesPlausiveis`. Não são a faixa normal da espécie.
- **Abertura do atendimento** (RF-04, RF-23, RF-54, RF-55): últimos atendimentos, dias desde o primeiro, sugestão de tipo, exames em aberto e inclusão de outro responsável.
