# One Piece Dashboard — Grand Line NoSQL Database (MongoDB)

Aplicação web full-stack desenvolvida para a disciplina de **Banco de Dados II (UNESP — Parte 2)**, resultado da migração completa de um banco relacional **PostgreSQL (32 tabelas em 3FN + 1 view)** para o paradigma orientado a documentos no **MongoDB (9 coleções coesas com `$jsonSchema` e índices)**.

---

## 🌊 Visão Geral da Migração (SQL ➔ NoSQL)

O banco original de *One Piece* foi remodelado respeitando integralmente o **Modelo Entidade-Relacionamento (MER)**, mas aplicando padrões idiomáticos de modelagem NoSQL:

* **Polymorphic Pattern (Herança 1:1):** `Pessoa` (`Pirata`, `Marinheiro`, `Revolucionario`, `Civil`), `Organizacao` (`Bando`, `Marinha`, `Governo_Mundial`, `Exercito_Revolucionario`) e `Poneglyph` (`Historico`, `Rota`) foram consolidados em coleções únicas com subdocumentos especializados.
* **Embedding (1:N e N:N):** `titulos`, `armas`, `sistemas_combate`, `cargos`, `artefatos`, `eventos` e `tecnicas` são embutidos nos documentos principais, eliminando tabelas associativas e múltiplos `JOIN`s.
* **Extended Reference Pattern:** `akuma_no_mi` e `organizacoes` mantêm coleções mestres independentes enquanto projeções leves são embutidas em `personagens`, eliminando a necessidade da view SQL `vw_onepiecedle_characters` (que antes exigia 11 `JOIN`s).
* **Conexão Resiliente (Cloud-First + Local Fallback):** O backend tenta primeiro conectar ao banco **MongoDB Atlas** em nuvem (`MONGODB_URI` no Render.io); caso esteja indisponível ou não configurado em desenvolvimento local, realiza fallback automático para o **MongoDB local (Docker ou `localhost:27017`)**.

---

## 🧭 Funcionalidades: "Grand Line Voyage"

A interface é uma viagem pela Grand Line: cada **ilha** da rota no topo demonstra uma parte da migração. Rotas com hash permitem links diretos (ex.: `#/missoes/busca3`).

| Ilha (rota) | O que demonstra |
| :--- | :--- |
| **Porto de Partida** (`#/porto`) | Diário de bordo (KPIs), cartazes WANTED dos capitães da Busca 3 (download PNG) e gráficos de distribuição. |
| **Carta Náutica** (`#/migracao`) | Animação das **32 tabelas** do PostgreSQL embarcando nas **9 coleções** do MongoDB; a view `vw_onepiecedle_characters` "afunda". Cada navio mostra padrões de modelagem, índices, `$jsonSchema` e um documento representativo. |
| **Biblioteca de Ohara** (`#/biblioteca/<coleção>`) | Estante com as 9 coleções, cada uma com seu estilo de cartão (cartazes, frutas, bandeiras, plantas de navio, mapas, Poneglyphs, painéis de mangá...). Qualquer documento pode ser **decifrado** (JSON real, com Embedded / Extended Reference / Polymorphic destacados). |
| **Mapa do Mundo** (`#/mapa`) | Mapa da Grand Line com as ilhas de `locais` e os personagens agrupados por `origem.mar` / `origem.terra_natal`. |
| **Marineford** (`#/missoes/<busca>`) | **Buscas 1, 2 e 3 do T1**: SQL × MQL lado a lado, tradução cláusula a cláusula, **viagem estágio a estágio** pelo pipeline (contagem de documentos em cada estágio), **Log Pose** (`explain()`: IXSCAN e índice usado) e selo de **paridade 100%** com o PostgreSQL. |
| **Den Den Mushi** (`#/console`) | **Construtor Haki** (monta o `find()` por cliques) + console MQL ao vivo: `find`, `aggregate`, `insertOne`, `updateOne`, `deleteOne` (com confirmação "Buster Call"), presets e campos clicáveis. |
| **Coliseu Corrida** (`#/arena`) | Compara dois documentos de `personagens` (recompensa, Haki, fruta, títulos, armas). |
| **Laugh Tale** (`#/onepiecedle`) | Onepiecedle: desafio diário, treino com `$sample` e "Quem comeu a fruta?". |

O **Vivre Card** de cada personagem tem a aba **SQL × Documento**: as 13 tabelas do T1 reconstruídas lado a lado com o documento do T2, ligadas por cor. Inserções disparam a edição especial do **World Economy News**.

O status da conexão é o **Den Den Mushi** do cabeçalho: acordado (Atlas), sonolento (fallback local) ou sem sinal.

**Tour guiado** (botão 🧭 no topo ou "Tour guiado" no Porto): 13 passos que percorrem cada ponto avaliado do trabalho (driver.js).
**Busca global** `Ctrl+K`: personagens, frutas, ilhas, navios, poneglyphs, arcos e as Buscas 1–3, tolerante a erros de digitação (Fuse.js).
**Atalhos:** teclas `1`–`8` navegam entre as ilhas, `/` foca a busca da página, `Esc` fecha janelas.

Bibliotecas de interface (CDN, sem build): Chart.js, html2canvas, Fuse.js, canvas-confetti (chuva de berries), driver.js.

### Estrutura do frontend (ES Modules, sem build)
```
frontend/
  index.html            # casca da SPA
  css/  tokens.css (cores/tema claro-escuro) · base.css · components.css · pages.css
  js/   main.js (rotas) · api.js · ui.js · poneglyph.js · charts.js · utils.js
        pages/ porto · migracao · biblioteca · missoes · console · arena · onepiecedle · recruit
```

### API das Missões (novo)
- `GET /api/missions`: Buscas 1–3 (SQL, pipeline, tradução, paridade)
- `GET /api/missions/{id}/run`: executa o pipeline
- `GET /api/missions/{id}/stages`: contagem e exemplo de documento a cada estágio
- `GET /api/missions/{id}/explain`: plano de execução resumido (IXSCAN/COLLSCAN, índice)

---

## 🚀 Como Executar

### 1. Docker Compose (com MongoDB local de fallback)
```bash
docker compose up --build
```
- **Frontend:** http://localhost:3000
- **Backend / Docs:** http://localhost:3001/docs

### 2. Executar ETL de Migração (PostgreSQL ➔ MongoDB)
```bash
# Com MONGODB_URI apontando para o Atlas ou vazio para usar o MongoDB local
python migration/migrate_pg_to_mongo.py
```

### 3. Deploy no Render.io + MongoDB Atlas (100% gratuito)
Passo a passo completo em [`docs/DEPLOY.md`](docs/DEPLOY.md).

O arquivo `render.yaml` já configura o serviço unificado (FastAPI servindo `/api/*` e o frontend em `/`). Basta definir a variável de ambiente `MONGODB_URI` no painel do Render com sua string de conexão do **MongoDB Atlas**.
