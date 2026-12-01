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

## 🧭 Funcionalidades da Aplicação

1. **Quartel-General (Visão Geral & Métricas):**
   * Carrossel interativo de **Cartazes WANTED** dos capitães com **download em PNG** (`html2canvas`) e acesso ao **Dossiê Vivre Card**.
   * KPIs ao vivo e **6 gráficos interativos** (Chart.js) cobrindo as **Buscas 1, 2 e 3**, Akuma no Mi, Facções e Mares de Origem.
2. **Enciclopédia da Grand Line:**
   * Navegação completa por **Personagens**, **Akuma no Mi**, **Organizações & Bandos**, **Navios**, **Poneglyphs**, **Ilhas & Artefatos**, **Arcos & Eventos** e **Sistemas de Combate**.
   * Filtros instantâneos, **Dossiê Vivre Card** com aba **"Ver Documento JSON (MongoDB)"** e formulários visuais de cadastro (**Recrutar Personagem** / **Catalogar Akuma no Mi**).
3. **Arena VS (Comparador):**
   * Comparação lado a lado de quaisquer dois personagens do MongoDB (recompensa proporcional, Akuma no Mi, Haki, armas e títulos) + botão **Duelo Aleatório**.
4. **Console MongoDB (MQL Playground) & Comparativo SQL ➔ NoSQL:**
   * Executa `find`, `aggregate`, `insertOne`, `updateOne` e `deleteOne` ao vivo com presets para **Busca 1**, **Busca 2** e **Busca 3**, visualização **Tabela ↔ JSON** e painel comparativo **SQL (T1) vs MQL (T2)**.
5. **Modelo NoSQL & Mapa de Migração:**
   * Inspeção ao vivo das **9 coleções MongoDB**, índices ativos, `$jsonSchema`, lista de tabelas SQL consolidadas em cada coleção e visualizador de documento JSON de exemplo.
6. **Onepiecedle Turbinado:**
   * **Desafio Diário**, **Treino Aleatório** (`$sample`) e novo **Desafio da Akuma no Mi**, com dicas progressivas, contador de *streak* e compartilhamento estilo Wordle.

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

### 3. Deploy no Render.io + MongoDB Atlas
O arquivo `render.yaml` já configura o serviço unificado (FastAPI servindo `/api/*` e o frontend em `/`). Basta definir a variável de ambiente `MONGODB_URI` no painel do Render com sua string de conexão do **MongoDB Atlas**.
