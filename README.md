# Lordão Academic — Front-end

Protótipo funcional do **Lordão Academic**, portal acadêmico da **ECIT Professor Lordão** (Bayeux · Paraíba).
Interface responsiva, mobile-first, em português, construída a partir da identidade visual entregue em
`identidade_visual/` e dos requisitos das duas versões do SRS (`lordaoacademic_SRS_Enxuta.docx` e
`Lordão Academic-srs-projeto-escolar.docx`).

> **Escopo atual: front-end + back-end integrados (autenticação e persistência).** As telas usam os
> dados de demonstração e salvam o estado via `/api/state`; a migração completa para um banco de
> dados relacional será feita nos próximos passos.

---

## Como rodar

Requer Node.js 18+. Não há build nem dependências externas.

```bash
npm start
```

Abre em <http://localhost:3000>. Um único processo (`backend/server.js`) serve o front-end e a API:

| Rota | Função |
| --- | --- |
| `POST /api/auth/login` | login por perfil |
| `POST /api/auth/register` · `/forgot` · `/change-password` | cadastro e senha |
| `GET/PUT /api/state` | estado da aplicação em `data/state.json` |
| `POST /api/upload` · `GET /api/files/...` | anexos em `data/uploads/` |
| `GET /api/boletim/:matricula` | boletim em PDF |
| `GET /api/health` | verificação de saúde |

Os dados ficam em `data/` por padrão. Para usar outro diretório (ex.: um volume em produção),
defina a variável `LORDAO_DATA_DIR`.

## Publicar no Railway

Deploy em produção: <https://lordao-academic-production.up.railway.app>

O serviço está no projeto `lordao-academic` do Railway, com:

- volume persistente montado em `/data`;
- variável `LORDAO_DATA_DIR=/data`;
- healthcheck em `/api/health` (configurado em `railway.json`);
- domínio público gerado pelo Railway.

### Deploy automático

Todo `push` na branch `main` publica uma nova versão via GitHub Actions
(`.github/workflows/deploy.yml`). O workflow usa o secret `RAILWAY_REFRESH_TOKEN` para
autenticar no Railway, empacota o projeto e envia para o serviço. Também pode ser
disparado manualmente em **Actions → Deploy to Railway → Run workflow**.

O secret `RAILWAY_REFRESH_TOKEN` é obrigatório e não deve ser commitado. Se ele expirar
ou for revogado, renove a autorização e atualize o secret:

```bash
gh secret set RAILWAY_REFRESH_TOKEN --repo <dono>/<repo>
```

### Configuração manual (do zero)

1. Crie um projeto no Railway e um serviço com o código deste repositório.
2. Crie um volume montado em `/data` e, em *Variables*, defina `LORDAO_DATA_DIR=/data`.
   Sem o volume, os dados são apagados a cada novo deploy.
3. O Railway detecta o Node e usa o `railway.json` (start: `node backend/server.js`,
   healthcheck: `/api/health`).
4. Em *Settings → Networking*, gere o domínio público.

O front-end e a API ficam na mesma origem, então não é preciso configurar CORS nem URL de API.

---

## Entrar na demonstração

Na tela de acesso escolha o **perfil** e informe o **login** e a **senha provisória** `lordao2026`.
A autenticação é feita pela API do Passo 1.

| Perfil      | Login         | Contexto                                  |
| ----------- | ------------- | ----------------------------------------- |
| Aluno       | maria.clara   | Agenda, atividades, notas e frequência     |
| Professor   | pedro.almeida | Turmas, publicação de atividades, diário  |
| Secretaria  | ana.lima      | Turmas, usuários e notícias da escola     |

---

## O que já está implementado

### Funcionalidades do SRS (front-end)

- **RF01 — Acesso e cadastro**: login por perfil, tela "criar minha conta" (solicitação de acesso
  liberada pela secretaria) e recuperação de senha.
- **RF02 — Pendências do aluno**: agenda semanal com aulas, avaliações e intervalos; lista de atividades
  com filtros (todas / pendentes / entregues / em atraso), prazo, valor e professor; entrega de atividade
  com anexo e comentário; boletim por disciplina com média, frequência e situação.
- **RF03 — Ações do professor**: visão geral do dia, minhas turmas, publicação de atividades com prazo,
  valor e formato, acompanhamento de entregas e diário de classe com lançamento de notas (1º–4º
  bimestre + média + situação) e registro de frequência (P / F / J). Atividades publicadas para o 2º B
  aparecem imediatamente para a aluna de demonstração, e as notas lançadas no diário sincronizam com o
  boletim.
- **RF04 — Secretaria**: painel da escola com totais dinâmicos, cadastro de turmas, gestão de logins
  (perfil, status de ativação) e gestão de notícias (publicar, editar, rascunho, excluir). Solicitações
  do cadastro entram como pendentes para ativação, e uma notícia publicada passa a aparecer no feed do
  aluno.

### Requisitos não funcionais

- **RNF01 — Temas**: tema escuro (padrão) e claro, alternáveis em qualquer tela, com preferência
  persistida em `localStorage`.
- **RNF02 — Resposta rápida**: SPA sem recarregamentos, roteamento por hash, dados em memória com
  persistência local (`lordao.data.v1`) e transições curtas.
- **RNF03 — Permissões por perfil**: cada perfil enxerga apenas o seu menu e as suas ações (interface
  pronta para receber as regras do back-end).

### Interface

- Layout mobile-first: barra inferior de navegação no celular, menu lateral no desktop.
- Modais em folha (bottom sheet) no celular e centralizados no desktop.
- Toasts, estados vazios, campos obrigatórios com validação e foco automático no primeiro campo inválido.
- Acessibilidade: navegação por teclado, `aria-*` nos componentes, link "pular para o conteúdo",
  contraste conferido nos dois temas e respeito a `prefers-reduced-motion`.

---

## Identidade visual

| Elemento            | Valor                                                      |
| ------------------- | ---------------------------------------------------------- |
| Branco marfim       | `#F4EFE0` — cor principal do site                          |
| Azul acizentado    | `#9AB5C1` — cor secundária                                 |
| Roxo-violeta médio | `#7C6BB8` — detalhes e destaques                            |
| Fundo escuro        | `#0A1624` — tema escuro da aplicação                        |
| Fundo escuro        | `#0A1624` — tema escuro da aplicação                        |
| Tipografia          | Raleway (interface) e Instrument Serif (títulos e tagline)  |

O logotipo (livro aberto + monograma **L+A**) foi redesenhado em SVG original para a aplicação —
`assets/img/favicon.svg` e o bloco `<svg>` de `assets/js/icons.js`.

---

## Estrutura

```
index.html                 página única da aplicação
assets/css/main.css        design system, componentes e responsividade
assets/js/icons.js         ícones em SVG inline e marca do logotipo
assets/js/data.js          dados de demonstração (usuários, turmas, notas, notícias…)
assets/js/app.js           roteamento, telas, modais, eventos e estado
assets/img/favicon.svg     ícone da aplicação
server.js                  atalho de compatibilidade -> backend/server.js
backend/server.js          servidor único: estáticos + autenticação + persistência
backend/store.js           banco JSON (usuários, sessões, solicitações)
backend/auth.js            hash de senha, tokens e IDs
railway.json               configuração de deploy no Railway
.github/workflows/deploy.yml  deploy automático a cada push na main
data/                      dados em tempo de execução (ignorado no git)
identidade_visual/         materiais de marca recebidos (referência)
```

---

## Próximos passos (back-end)

1. ✅ API de autenticação com os perfis aluno, professor e secretaria e senha provisória (Passo 1).
2. Persistência de usuários, turmas, atividades, notas, frequência e notícias.
3. Regra de notificação de responsáveis sobre notas e frequência (ponto levantado no SRS).
4. Upload real de arquivos (materiais e entregas) e geração de boletim em PDF.
5. Autorização por perfil no servidor, espelhando o que já existe na interface.
