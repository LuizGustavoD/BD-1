# Arquitetura do Sistema NoSQL & Infraestrutura Cloud

Este documento descreve a arquitetura atualizada do **One Piece — Grand Line NoSQL Database** após a migração de PostgreSQL (T1) para **MongoDB** (T2), incluindo a estratégia de conexão resiliente **Cloud-First com Fallback Local**.

---

## 1. Visão Geral da Arquitetura

```
                      +-----------------------------+
                      |       Navegador Web         |
                      |    (SPA One Piece Theme)    |
                      +--------------+--------------+
                                     | HTTPS (443)
                                     v
                      +-----------------------------+
                      |         RENDER.IO           |
                      |   FastAPI + Uvicorn (ASGI)  |
                      |   * REST API (/api/*)       |
                      |   * Static Frontend (/)     |
                      +--------------+--------------+
                                     |
                     +---------------+---------------+
                     | (1º) Cloud-First              | (2º) Fallback Automático
                     v                               v
          +---------------------+         +---------------------+
          |   MONGODB ATLAS     |         |   MONGODB LOCAL     |
          |  (Cloud Free Tier)  |         | (Docker / localhost)|
          |  9 Coleções NoSQL   |         |  9 Coleções NoSQL   |
          +---------------------+         +---------------------+
```

---

## 2. Estratégia de Conexão Cloud-First + Fallback Local

Implementada em `backend/src/database.py`:

1. **Prioridade 1 — Cloud (`MONGODB_URI`):** Ao iniciar, o backend tenta conectar à URI do **MongoDB Atlas** configurada no Render.io (timeout rápido de `4500ms` via `ping`).
2. **Prioridade 2 — Local Docker (`MONGODB_LOCAL_URI`):** Se `MONGODB_URI` não estiver definida ou estiver inacessível (ex.: desenvolvimento offline), o sistema cai automaticamente para `mongodb://mongo:27017/onepiece`.
3. **Prioridade 3 — Localhost:** Se não estiver rodando dentro do Docker Compose, tenta `mongodb://localhost:27017/onepiece`.

O modo ativo (`cloud`, `local-docker` ou `local-host`) é reportado em tempo real no endpoint `/api/health` e exibido no cabeçalho da aplicação.

---

## 3. Consolidação do Esquema (32 Tabelas 3FN ➔ 9 Coleções)

| Coleção MongoDB | Docs | Tabelas SQL Consolidadas (T1) | Padrão NoSQL Aplicado |
| :--- | :---: | :--- | :--- |
| `personagens` | 74 | `pessoa`, `pirata`, `marinheiro`, `revolucionario`, `civil`, `pessoa_akumanomi`, `pessoa_arma`, `pessoa_cargo`, `pessoa_sistema_combate`, `pessoa_titulo` | Polymorphic + Embedding + Extended Reference |
| `organizacoes` | 44 | `organizacao`, `bando`, `marinha`, `governo_mundial`, `exercito_revolucionario`, `cargo`, `tripulacao` | Polymorphic + Embedding 1:N |
| `akuma_no_mi` | 37 | `akuma_no_mi` | Catálogo Mestre + Extended Reference (`usuarios`) |
| `navios` | 14 | `navio` | Catálogo Mestre + Vínculo de Tripulação |
| `locais` | 26 | `localizacao`, `artefato` | Embedding 1:N |
| `poneglyphs` | 10 | `poneglyph`, `historico`, `rota`, `localizacao_poneglyph` | Polymorphic + Embedding N:N |
| `arcos_eventos` | 12 | `arco`, `evento` | Embedding 1:N |
| `sistemas_combate` | 10 | `sistema_combate`, `tecnica` | Embedding 1:N |
| `catalogos_dominio` | 38 | `especie`, `arma`, `titulo` | Single Collection / Bucket Pattern |

**Total:** 32 tabelas + 1 view (`vw_onepiecedle_characters`) migradas para **9 coleções** com **265 documentos**, validação `$jsonSchema` e **10 índices** (incluindo índices de texto `$text` e índices compostos dedicados às Buscas 1, 2 e 3).
