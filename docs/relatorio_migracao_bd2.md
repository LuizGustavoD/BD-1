# Trabalho de Banco de Dados II — Parte 2: Migração para MongoDB (NoSQL)

**Projeto:** One Piece — Grand Line NoSQL Database  
**Origem (BD I / T1):** PostgreSQL 16 (Neon DB — 32 tabelas em 3FN + 1 view)  
**Destino (BD II / T2):** MongoDB 7 (MongoDB Atlas + Fallback Docker Local — 9 coleções, 265 documentos)  

---

## 1. Processo de Migração, Ferramentas e Passos Utilizados

Para realizar a migração do banco relacional PostgreSQL para o paradigma orientado a documentos no MongoDB de forma reprodutível, auditável e sem perda de dados, adotamos um pipeline ETL automatizado em Python:

- **Ferramentas utilizadas:** Python 3.11+, `psycopg2-binary` (extração do PostgreSQL/Neon DB), `pymongo` + `dnspython` (carga, validação e consultas no MongoDB Atlas e local), Docker Compose (`mongo:7`), FastAPI + Uvicorn (backend REST) e Render.io (hospedagem).
- **Passo 1 — Inspeção e Snapshot (`migration/inspect_pg.py`):** Mapeamento via `information_schema` de todas as 32 tabelas, chaves primárias, chaves estrangeiras, contagens de linhas e definição da view `vw_onepiecedle_characters`, gerando um snapshot JSON (`pg_snapshot.json`).
- **Passo 2 — Remodelagem Orientada a Documentos:** Consolidação das 32 tabelas 3FN em **9 coleções coesas** respeitando integralmente o MER original, aplicando *Polymorphic Pattern*, *Embedding* e *Extended Reference Pattern*.
- **Passo 3 — Carga, Validação de Esquema e Índices (`migration/migrate_pg_to_mongo.py`):** Inserção dos 265 documentos nas 9 coleções, aplicação de validador `$jsonSchema` em `personagens` e criação de 10 índices (incluindo índices `$text` e índices compostos dedicados às Buscas 1, 2 e 3).
- **Passo 4 — Auditoria Automática de Equivalência:** Execução paralela das Buscas 1, 2 e 3 no PostgreSQL e no MongoDB com comparação linha a linha (100% de paridade confirmada).
- **Passo 5 — Refatoração da Aplicação & Fallback Resiliente:** Migração completa do backend FastAPI de SQLAlchemy para PyMongo com estratégia **Cloud-First** (MongoDB Atlas no Render.io) e **Fallback Local automático** (Docker/localhost), além de redesign completo da interface temática de *One Piece*.

## 2. Principais Dificuldades Encontradas

1. **Quebra do pensamento relacional (evitar o anti-pattern de 32 tabelas ➔ 32 coleções):** Replicar 1:1 as 32 tabelas exigiria múltiplos `$lookup` em runtime e destruiria os ganhos do NoSQL. O desafio foi equilibrar *embedding* (para leituras rápidas) com coleções mestres independentes (`akuma_no_mi`, `organizacoes`, `navios`).
2. **Mapeamento de Herança 1:1 (Superclasses e Subclasses):** No PostgreSQL, `Pessoa` dividia-se em `Pirata`, `Marinheiro`, `Revolucionario` e `Civil`; `Organizacao` em 4 subclasses; e `Poneglyph` em `Historico` e `Rota`. Em MongoDB, resolvemos com o *Polymorphic Pattern* (campo discriminador `tipo_pessoa` + subdocumento `detalhes_tipo`).
3. **Substituição da View Analítica (`vw_onepiecedle_characters`):** A view original executava 11 `JOIN`s + `ROW_NUMBER()` para montar o perfil do personagem no jogo Onepiecedle. Ao consolidar os vínculos dentro de `personagens`, eliminamos a view e reduzimos o custo para 1 leitura direta por documento.
4. **Reescrita da Busca 3 (CTE + `HAVING` + 8 `JOIN`s):** Exigiu estruturar um pipeline de agregação com `$unwind` em `cargos`, `$group` acumulando `soma_recompensas` e capturando simultaneamente os dados do Capitão via `$cond`, seguido de `$match` pós-agrupamento (equivalente ao `HAVING`).

## 3. Tabelas e Relações que Sofreram Grandes Mudanças

| Coleção MongoDB | Docs | Tabelas SQL Consolidadas (T1) | Mudança / Padrão NoSQL |
| :--- | :---: | :--- | :--- |
| `personagens` | 74 | `pessoa`, `pirata`, `marinheiro`, `revolucionario`, `civil`, `pessoa_akumanomi`, `pessoa_arma`, `pessoa_cargo`, `pessoa_sistema_combate`, `pessoa_titulo` | Polymorphic Pattern (herança 1:1) + Embedding (N:N) + Extended Reference (espécie, origem, fruta, organização) |
| `organizacoes` | 44 | `organizacao`, `bando`, `marinha`, `governo_mundial`, `exercito_revolucionario`, `cargo`, `tripulacao` | Polymorphic Pattern (subclasses 1:1) + Embedding 1:N (cargos e tripulações) |
| `akuma_no_mi` | 37 | `akuma_no_mi` | Catálogo Mestre + Extended Reference de usuários |
| `navios` | 14 | `navio` | Catálogo Mestre + referência à tripulação/bando |
| `locais` | 26 | `localizacao`, `artefato` | Embedding 1:N (artefatos embutidos na localização) |
| `poneglyphs` | 10 | `poneglyph`, `historico`, `rota`, `localizacao_poneglyph` | Polymorphic Pattern (Histórico / Rota) + Embedding N:N (localizações) |
| `arcos_eventos` | 12 | `arco`, `evento` | Embedding 1:N (eventos embutidos no arco narrativo) |
| `sistemas_combate` | 10 | `sistema_combate`, `tecnica` | Embedding 1:N (técnicas embutidas no sistema de combate) |
| `catalogos_dominio` | 38 | `especie`, `arma`, `titulo` | Single Collection / Bucket Pattern para catálogos auxiliares |

## 4. Estrutura Final Representativa de Cada Coleção (1 Documento por Coleção)

### Coleção `personagens` (74 documentos)
- **Origem SQL:** pessoa, pirata, marinheiro, revolucionario, civil, pessoa_akumanomi, pessoa_arma, pessoa_cargo, pessoa_sistema_combate, pessoa_titulo
- **Estratégia:** Polymorphic Pattern (herança 1:1) + Embedding (N:N) + Extended Reference (espécie, origem, fruta, organização)

```json
{
  "_id": 1,
  "id_pessoa": 1,
  "nome": "Curly Dadan",
  "alcunha": "Chefe dos Bandidos",
  "genero": "Feminino",
  "status": "Vivo",
  "foto_url": "assets/luffy.png",
  "tipo_pessoa": "Civil",
  "tipos": [
    "Civil"
  ],
  "recompensa": 0,
  "detalhes_tipo": {
    "civil": {
      "familia": "Familia Dadan",
      "trabalho": "Chefe de bandidos"
    }
  },
  "especie": {
    "id_especie": 1,
    "nome": "Humano",
    "habilidade": null
  },
  "origem": {
    "id_localizacao": 1,
    "terra_natal": "Vila Fuchsia",
    "tipo_local": "Vila",
    "mar": "East Blue"
  },
  "afiliacao_principal": "Civil",
  "tipo_afiliacao_principal": "Civil",
  "akuma_no_mi": [],
  "titulos": [],
  "armas": [],
  "sistemas_combate": [],
  "cargos": [],
  "jogavel_onepiecedle": true
}
```

### Coleção `organizacoes` (44 documentos)
- **Origem SQL:** organizacao, bando, marinha, governo_mundial, exercito_revolucionario, cargo, tripulacao
- **Estratégia:** Polymorphic Pattern (subclasses 1:1) + Embedding 1:N (cargos e tripulações)

```json
{
  "_id": 1,
  "id_organizacao": 1,
  "nome": "Piratas do Chapeu de Palha",
  "tipo": "Bando",
  "poder": "Tres monstros e um capitao Yonkou",
  "limitacoes": "Tripulacao pequena",
  "detalhes_tipo": {
    "bando": {
      "bandeira": "Jolly Roger de Piratas do Chapeu de Palha",
      "qtd_tripulacoes": 1
    }
  },
  "cargos": [
    {
      "id_cargo": 1,
      "nome": "Capitao",
      "nivel_hierarquico": 1,
      "responsabilidades": "Comandar o bando e decidir a rota"
    },
    {
      "id_cargo": 65,
      "nome": "Imediato",
      "nivel_hierarquico": 2,
      "responsabilidades": "Substituir o capitao e liderar o combate"
    },
    {
      "id_cargo": 57,
      "nome": "Timoneiro",
      "nivel_hierarquico": 3,
      "responsabilidades": "Conduzir o navio"
    },
    {
      "id_cargo": 58,
      "nome": "Musico",
      "nivel_hierarquico": 3,
      "responsabilidades": "Animar a tripulacao"
    },
    {
      "id_cargo": 59,
      "nome": "Carpinteiro",
      "nivel_hierarquico": 3,
      "responsabilidades": "Construir e reparar o navio"
    },
    {
      "id_cargo": 60,
      "nome": "Atirador",
      "nivel_hierarquico": 3,
      "responsabilidades": "Ataques de longa distancia"
    },
    {
      "id_cargo": 61,
      "nome": "Arqueologa",
      "nivel_hierarquico": 3,
      "responsabilidades": "Decifrar Poneglyphs e registros antigos"
    },
    {
      "id_cargo": 62,
      "nome": "Medico",
      "nivel_hierarquico": 3,
      "responsabilidades": "Cuidar dos feridos"
    },
    {
      "id_cargo": 63,
      "nome": "Cozinheiro",
      "nivel_hierarquico": 3,
      "responsabilidades": "Alimentar a tripulacao"
    },
    {
      "id_cargo": 64,
      "nome": "Navegadora",
      "nivel_hierarquico": 3,
      "responsabilidades": "Tracar rotas e ler o clima"
    },
    {
      "id_cargo": 14,
      "nome": "Tripulante",
      "nivel_hierarquico": 5,
      "responsabilidades": "Combater e operar o navio"
    }
  ],
  "tripulacoes": [
    {
      "id_tripulacao": 1,
      "nome": "Tripulacao do Thousand Sunny",
      "qtd_integrantes": 10,
      "estado_atual": "Ativa",
      "navio": {
        "id_navio": 1,
        "nome": "Thousand Sunny",
        "tipo": "Brigue"
      }
    }
  ]
}
```

### Coleção `akuma_no_mi` (37 documentos)
- **Origem SQL:** akuma_no_mi
- **Estratégia:** Catálogo Mestre + Extended Reference de usuários

```json
{
  "_id": 1,
  "id_akuma": 1,
  "nome": "Gomu Gomu no Mi",
  "tipo": "Paramecia",
  "poder": "Transforma o corpo do usuario em borracha",
  "limitacoes": "Nao nada; fraco contra cortes",
  "usuarios": [
    {
      "id_pessoa": 5,
      "nome": "Monkey D. Luffy",
      "alcunha": "Chapeu de Palha",
      "tipo_pessoa": "Pirata"
    }
  ]
}
```

### Coleção `navios` (14 documentos)
- **Origem SQL:** navio
- **Estratégia:** Catálogo Mestre + referência à tripulação/bando

```json
{
  "_id": 1,
  "id_navio": 1,
  "nome": "Thousand Sunny",
  "tipo": "Brigue",
  "capacidade": 15,
  "estado_atual": "Ativo",
  "tripulacao_vinculada": {
    "id_tripulacao": 1,
    "nome_tripulacao": "Tripulacao do Thousand Sunny",
    "organizacao_id": 1,
    "organizacao_nome": "Piratas do Chapeu de Palha"
  }
}
```

### Coleção `locais` (26 documentos)
- **Origem SQL:** localizacao, artefato
- **Estratégia:** Embedding 1:N (artefatos embutidos na localização)

```json
{
  "_id": 1,
  "id_localizacao": 1,
  "nome": "Vila Fuchsia",
  "tipo_local": "Vila",
  "mar": "East Blue",
  "artefatos": [
    {
      "id_artefato": 1,
      "nome": "Bandeira dos Chapeus de Palha",
      "descricao": "Jolly Roger pintado por Luffy"
    }
  ]
}
```

### Coleção `poneglyphs` (10 documentos)
- **Origem SQL:** poneglyph, historico, rota, localizacao_poneglyph
- **Estratégia:** Polymorphic Pattern (Histórico / Rota) + Embedding N:N (localizações)

```json
{
  "_id": 1,
  "id_poneglyph": 1,
  "nome": "Road Poneglyph de Zou",
  "tipo_conteudo": "Rota",
  "relevancia_historica": 10,
  "subtipo": "Rota",
  "detalhes_tipo": {
    "rota": {
      "ponto_geografico": "Reino de Mokomo, em Zou",
      "indicador_rota": "Primeira coordenada para Laugh Tale"
    }
  },
  "localizacoes": [
    {
      "id_localizacao": 17,
      "nome": "Zou",
      "tipo_local": "Ilha",
      "mar": "Novo Mundo"
    }
  ]
}
```

### Coleção `arcos_eventos` (12 documentos)
- **Origem SQL:** arco, evento
- **Estratégia:** Embedding 1:N (eventos embutidos no arco narrativo)

```json
{
  "_id": 1,
  "id_arco": 1,
  "nome": "Romance Dawn",
  "capitulo_inicio": 1,
  "capitulo_fim": 7,
  "narrativa_principal": "Inicio da jornada de Luffy no East Blue",
  "eventos": [
    {
      "id_evento": 1,
      "nome": "Partida de Monkey D. Luffy",
      "data_evento": "1522-05-05",
      "categoria_evento": "Jornada",
      "impacto": 5,
      "localizacao": {
        "id_localizacao": 1,
        "nome": "Vila Fuchsia",
        "mar": "East Blue"
      }
    },
    {
      "id_evento": 3,
      "nome": "Execucao de Gol D. Roger",
      "data_evento": "1500-12-24",
      "categoria_evento": "Historico",
      "impacto": 10,
      "localizacao": {
        "id_localizacao": 4,
        "nome": "Loguetown",
        "mar": "East Blue"
      }
    }
  ]
}
```

### Coleção `sistemas_combate` (10 documentos)
- **Origem SQL:** sistema_combate, tecnica
- **Estratégia:** Embedding 1:N (técnicas embutidas no sistema de combate)

```json
{
  "_id": 1,
  "id_sistema": 1,
  "nome_sistema": "Haki do Armamento",
  "categoria_combate": "Haki",
  "descricao": "Reveste o corpo com armadura invisivel de espirito",
  "tecnicas": [
    {
      "id_tecnica": 1,
      "nome": "Ryuo",
      "descricao": "Aplicacao avancada do Haki aprendida em Wano"
    },
    {
      "id_tecnica": 2,
      "nome": "Busoshoku: Koka",
      "descricao": "Endurece o corpo deixando-o negro como aco"
    }
  ]
}
```

### Coleção `catalogos_dominio` (38 documentos)
- **Origem SQL:** especie, arma, titulo
- **Estratégia:** Single Collection / Bucket Pattern para catálogos auxiliares

```json
{
  "_id": "especie_1",
  "categoria": "especie",
  "id_origem": 1,
  "nome": "Humano",
  "descricao": "Especie mais numerosa do mundo, presente em todos os mares",
  "habilidade": null
}
```

## 5. Buscas do Trabalho 3 de BD 1 em MongoDB

> **Validação Automática PostgreSQL vs MongoDB:** Busca 1 = `True` ({'mongo': 7, 'pg': 7}) | Busca 2 = `True` ({'mongo': 8, 'pg': 8}) | Busca 3 = `True` ({'mongo': 12, 'pg': 12}).

### Busca 1 — Personagens com título Shichibukai ordenados por recompensa
Eliminou **3 JOINs** (`Pessoa` ➔ `Pirata` ➔ `Pessoa_Titulo` ➔ `Titulo`).
```javascript
db.personagens.aggregate([
  { $match: { tipos: "Pirata", "titulos.nome": "Shichibukai" } },
  { $project: { _id: 0, personagem: "$nome", alcunha: 1, recompensa: "$detalhes_tipo.pirata.recompensa" } },
  { $sort: { recompensa: -1 } }
])
```

### Busca 2 — Marinheiros usuários de Akuma no Mi ordenados por patente e nome
Eliminou **4 JOINs** (`Marinheiro` ➔ `Pessoa` ➔ `Especie` ➔ `Pessoa_AkumaNoMi` ➔ `Akuma_no_Mi`).
```javascript
db.personagens.aggregate([
  { $match: { tipos: "Marinheiro", "akuma_no_mi.0": { $exists: true } } },
  { $unwind: "$akuma_no_mi" },
  { $project: {
      _id: 0,
      patente: "$detalhes_tipo.marinheiro.patente",
      personagem: "$nome",
      alcunha: 1,
      especie: "$especie.nome",
      fruta: "$akuma_no_mi.nome",
      tipo_fruta: "$akuma_no_mi.tipo"
  }},
  { $sort: { patente: 1, personagem: 1 } }
])
```

### Busca 3 — Bandos com soma de recompensas > 1.000.000 Berries e dados do Capitão
Substituiu **CTE (`WITH soma_bando`) + `HAVING` + 8 JOINs** por um único **Aggregation Pipeline**.
```javascript
db.personagens.aggregate([
  { $match: { tipos: "Pirata" } },
  { $unwind: "$cargos" },
  { $match: { "cargos.organizacao_tipo": "Bando" } },
  { $group: {
      _id: "$cargos.organizacao_id",
      bando: { $first: "$cargos.organizacao_nome" },
      soma_recompensas: { $sum: "$detalhes_tipo.pirata.recompensa" },
      capitaes: {
        $push: {
          $cond: [
            { $eq: ["$cargos.nome", "Capitao"] },
            { capitao: "$nome", alcunha: "$alcunha", recompensa_capitao: "$detalhes_tipo.pirata.recompensa" },
            "$$REMOVE"
          ]
        }
      }
  }},
  { $match: { soma_recompensas: { $gt: 1000000 } } },
  { $unwind: "$capitaes" },
  { $project: {
      _id: 0,
      capitao: "$capitaes.capitao",
      alcunha: "$capitaes.alcunha",
      recompensa_capitao: "$capitaes.recompensa_capitao",
      bando: 1,
      soma_recompensas: 1
  }},
  { $sort: { soma_recompensas: -1 } }
])
```

## 6. Links de Entrega

- **Repositório GitHub (Aplicação atualizada para MongoDB):** https://github.com/LuizGustavoD/BD-1
- **Aplicação Hospedada (Render.io + MongoDB Atlas):** *(inserir URL pública do Render após o deploy da branch `main`)*
