# Prontuário Vet

Angular 22 + Angular Material + json-server (API mock com autenticação). Todos os dados vêm da API.

## Rodar
```bash
npm install
npm run dev      # API (3000) + Angular (4200) juntos
# ou em dois terminais: npm run api  /  npm start
```
Requer Node 22.22.3+ (ou 24.15+/26).

## Telas e menu
`/login` (T01) → `/inicio` (T02, por perfil). Menu: **Início**, **Buscar paciente** (T03), **Pacientes**, **Responsáveis**, **Ficha do animal**.

| Módulo | Rotas | O que faz |
|---|---|---|
| Responsáveis | `/responsaveis`, `/responsaveis/novo`, `/responsaveis/:id/editar` | CRUD (T04): busca, paginação, duplicidade por telefone, CEP |
| Pacientes | `/animais`, `/animais/novo`, `/animais/:id/editar` | CRUD do animal; prontuário gerado pela API |
| Ficha do animal | `/ficha-animal`, `/ficha-animal/:id` | Prontuário (T06) com CRUD de atendimentos, prescrições, exames e vacinas |
| Responsável técnico | `/responsavel-tecnico` | RT vigente, ART e histórico (rt, admin, coord) |
| Recuperação de senha | `/recuperar-senha`, `/redefinir-senha` | Link de uso único (em desenvolvimento, a API devolve o link) |

Regras de integridade (API): responsável com pacientes e paciente com registros no prontuário não podem ser excluídos.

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

**Regras de login (servidor, `server/server.js`):** bloqueio após N tentativas erradas, sessão que expira após N minutos sem uso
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
server/                    API: server.js (auth), regras.js (validação/integridade), pacientes.js (busca), users.json, db.json
src/app/shared             badge de situação, cabeçalho de página, diálogos (confirmar / formulário), lista paginada
src/styles                 design system (tokens, tema Material, componentes)
src/app/core/models        tipos do domínio
src/app/core/api           CrudService (base REST) + services (Responsavel, Animal, prontuário, Ficha, Inicio, Busca, Dominio, Cep)
src/app/core/interceptors  authInterceptor (Bearer + logout em 401)
src/app/pages              login, recuperar/redefinir-senha, inicio, busca-paciente, responsaveis, pacientes, ficha-animal
```

## Trocar o json-server pela API real
Todo acesso HTTP passa por `src/app/core/api/*` e usa `environment.apiUrl`. O contrato esperado é REST:
`GET /recurso?q=&_page=&_limit=&_sort=&_order=` (lista; total no cabeçalho `X-Total-Count`), `GET/POST/PUT/DELETE /recurso/:id`,
`POST /auth/login`, `GET /auth/config`, `POST /auth/recuperar-senha`, `POST /auth/redefinir-senha`, `GET /pacientes/busca`, `GET /dominios`.
Se os nomes de parâmetros forem outros, ajuste só `CrudService` (`parametros()` e `listar()`).
