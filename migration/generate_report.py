"""Gera o Relatório Técnico de Migração (Markdown + HTML + PDF) para BD II - Parte 2."""
import html
import json
import subprocess
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
DOCS_DIR = ROOT_DIR / "docs"
DOCS_DIR.mkdir(exist_ok=True)

samples = json.loads((BASE_DIR / "sample_documents.json").read_text(encoding="utf-8"))
validation = json.loads((BASE_DIR / "validation_report.json").read_text(encoding="utf-8"))

BUSCA1_MQL = """db.personagens.aggregate([
  { $match: { tipos: "Pirata", "titulos.nome": "Shichibukai" } },
  { $project: { _id: 0, personagem: "$nome", alcunha: 1, recompensa: "$detalhes_tipo.pirata.recompensa" } },
  { $sort: { recompensa: -1 } }
])"""

BUSCA2_MQL = """db.personagens.aggregate([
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
])"""

BUSCA3_MQL = """db.personagens.aggregate([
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
])"""


def build_markdown() -> str:
    lines = [
        "# Trabalho de Banco de Dados II — Parte 2: Migração para MongoDB (NoSQL)",
        "",
        "**Projeto:** One Piece — Grand Line NoSQL Database  ",
        "**Origem (BD I / T1):** PostgreSQL 16 (Neon DB — 32 tabelas em 3FN + 1 view)  ",
        "**Destino (BD II / T2):** MongoDB 7 (MongoDB Atlas + Fallback Docker Local — 9 coleções, 265 documentos)  ",
        "",
        "---",
        "",
        "## 1. Processo de Migração, Ferramentas e Passos Utilizados",
        "",
        "Para realizar a migração do banco relacional PostgreSQL para o paradigma orientado a documentos no MongoDB de forma reprodutível, auditável e sem perda de dados, adotamos um pipeline ETL automatizado em Python:",
        "",
        "- **Ferramentas utilizadas:** Python 3.11+, `psycopg2-binary` (extração do PostgreSQL/Neon DB), `pymongo` + `dnspython` (carga, validação e consultas no MongoDB Atlas e local), Docker Compose (`mongo:7`), FastAPI + Uvicorn (backend REST) e Render.io (hospedagem).",
        "- **Passo 1 — Inspeção e Snapshot (`migration/inspect_pg.py`):** Mapeamento via `information_schema` de todas as 32 tabelas, chaves primárias, chaves estrangeiras, contagens de linhas e definição da view `vw_onepiecedle_characters`, gerando um snapshot JSON (`pg_snapshot.json`).",
        "- **Passo 2 — Remodelagem Orientada a Documentos:** Consolidação das 32 tabelas 3FN em **9 coleções coesas** respeitando integralmente o MER original, aplicando *Polymorphic Pattern*, *Embedding* e *Extended Reference Pattern*.",
        "- **Passo 3 — Carga, Validação de Esquema e Índices (`migration/migrate_pg_to_mongo.py`):** Inserção dos 265 documentos nas 9 coleções, aplicação de validador `$jsonSchema` em `personagens` e criação de 10 índices (incluindo índices `$text` e índices compostos dedicados às Buscas 1, 2 e 3).",
        "- **Passo 4 — Auditoria Automática de Equivalência:** Execução paralela das Buscas 1, 2 e 3 no PostgreSQL e no MongoDB com comparação linha a linha (100% de paridade confirmada).",
        "- **Passo 5 — Refatoração da Aplicação & Fallback Resiliente:** Migração completa do backend FastAPI de SQLAlchemy para PyMongo com estratégia **Cloud-First** (MongoDB Atlas no Render.io) e **Fallback Local automático** (Docker/localhost), além de redesign completo da interface temática de *One Piece*.",
        "",
        "## 2. Principais Dificuldades Encontradas",
        "",
        "1. **Quebra do pensamento relacional (evitar o anti-pattern de 32 tabelas ➔ 32 coleções):** Replicar 1:1 as 32 tabelas exigiria múltiplos `$lookup` em runtime e destruiria os ganhos do NoSQL. O desafio foi equilibrar *embedding* (para leituras rápidas) com coleções mestres independentes (`akuma_no_mi`, `organizacoes`, `navios`).",
        "2. **Mapeamento de Herança 1:1 (Superclasses e Subclasses):** No PostgreSQL, `Pessoa` dividia-se em `Pirata`, `Marinheiro`, `Revolucionario` e `Civil`; `Organizacao` em 4 subclasses; e `Poneglyph` em `Historico` e `Rota`. Em MongoDB, resolvemos com o *Polymorphic Pattern* (campo discriminador `tipo_pessoa` + subdocumento `detalhes_tipo`).",
        "3. **Substituição da View Analítica (`vw_onepiecedle_characters`):** A view original executava 11 `JOIN`s + `ROW_NUMBER()` para montar o perfil do personagem no jogo Onepiecedle. Ao consolidar os vínculos dentro de `personagens`, eliminamos a view e reduzimos o custo para 1 leitura direta por documento.",
        "4. **Reescrita da Busca 3 (CTE + `HAVING` + 8 `JOIN`s):** Exigiu estruturar um pipeline de agregação com `$unwind` em `cargos`, `$group` acumulando `soma_recompensas` e capturando simultaneamente os dados do Capitão via `$cond`, seguido de `$match` pós-agrupamento (equivalente ao `HAVING`).",
        "",
        "## 3. Tabelas e Relações que Sofreram Grandes Mudanças",
        "",
        "| Coleção MongoDB | Docs | Tabelas SQL Consolidadas (T1) | Mudança / Padrão NoSQL |",
        "| :--- | :---: | :--- | :--- |",
    ]

    for col_name, info in samples.items():
        orig = ", ".join(f"`{t}`" for t in info["origem_sql"])
        lines.append(f"| `{col_name}` | {info['total_documentos']} | {orig} | {info['estrategia']} |")

    lines += [
        "",
        "## 4. Estrutura Final Representativa de Cada Coleção (1 Documento por Coleção)",
        "",
    ]

    for col_name, info in samples.items():
        lines.append(f"### Coleção `{col_name}` ({info['total_documentos']} documentos)")
        lines.append(f"- **Origem SQL:** {', '.join(info['origem_sql'])}")
        lines.append(f"- **Estratégia:** {info['estrategia']}")
        lines.append("")
        lines.append("```json")
        lines.append(json.dumps(info["documento_exemplo"], indent=2, ensure_ascii=False))
        lines.append("```")
        lines.append("")

    cmp = validation.get("pg_comparison", {})
    lines += [
        "## 5. Buscas do Trabalho 3 de BD 1 em MongoDB",
        "",
        f"> **Validação Automática PostgreSQL vs MongoDB:** Busca 1 = `{cmp.get('busca1_match')}` ({cmp.get('busca1_counts')}) | Busca 2 = `{cmp.get('busca2_match')}` ({cmp.get('busca2_counts')}) | Busca 3 = `{cmp.get('busca3_match')}` ({cmp.get('busca3_counts')}).",
        "",
        "### Busca 1 — Personagens com título Shichibukai ordenados por recompensa",
        "Eliminou **3 JOINs** (`Pessoa` ➔ `Pirata` ➔ `Pessoa_Titulo` ➔ `Titulo`).",
        "```javascript",
        BUSCA1_MQL,
        "```",
        "",
        "### Busca 2 — Marinheiros usuários de Akuma no Mi ordenados por patente e nome",
        "Eliminou **4 JOINs** (`Marinheiro` ➔ `Pessoa` ➔ `Especie` ➔ `Pessoa_AkumaNoMi` ➔ `Akuma_no_Mi`).",
        "```javascript",
        BUSCA2_MQL,
        "```",
        "",
        "### Busca 3 — Bandos com soma de recompensas > 1.000.000 Berries e dados do Capitão",
        "Substituiu **CTE (`WITH soma_bando`) + `HAVING` + 8 JOINs** por um único **Aggregation Pipeline**.",
        "```javascript",
        BUSCA3_MQL,
        "```",
        "",
        "## 6. Links de Entrega",
        "",
        "- **Repositório GitHub (Aplicação atualizada para MongoDB):** https://github.com/LuizGustavoD/BD-1",
        "- **Aplicação Hospedada (Render.io + MongoDB Atlas):** *(inserir URL pública do Render após o deploy da branch `main`)*",
        "",
    ]
    return "\n".join(lines)


def build_html() -> str:
    rows_html = []
    for col_name, info in samples.items():
        orig = ", ".join(f"<code>{html.escape(t)}</code>" for t in info["origem_sql"])
        rows_html.append(
            f"<tr><td><strong><code>{html.escape(col_name)}</code></strong></td>"
            f"<td style='text-align:center'>{info['total_documentos']}</td>"
            f"<td>{orig}</td>"
            f"<td>{html.escape(info['estrategia'])}</td></tr>"
        )

    docs_html = []
    for col_name, info in samples.items():
        doc_str = html.escape(json.dumps(info["documento_exemplo"], indent=2, ensure_ascii=False))
        docs_html.append(f"""
        <div class="doc-block">
          <h3>Coleção <code>{html.escape(col_name)}</code> <span class="pill">{info['total_documentos']} docs</span></h3>
          <p class="meta"><strong>Tabelas SQL consolidadas:</strong> {', '.join(html.escape(t) for t in info['origem_sql'])}<br>
          <strong>Estratégia:</strong> {html.escape(info['estrategia'])}</p>
          <pre>{doc_str}</pre>
        </div>
        """)

    cmp = validation.get("pg_comparison", {})
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Relatório de Migração NoSQL — BD II (Parte 2)</title>
<style>
  @page {{ size: A4; margin: 16mm 14mm; }}
  body {{ font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 10.5pt; line-height: 1.5; }}
  .cover {{ border-bottom: 3px solid #b45309; padding-bottom: 12px; margin-bottom: 18px; }}
  h1 {{ font-size: 18pt; color: #7c2d12; margin: 0 0 6px; }}
  h2 {{ font-size: 13pt; color: #92400e; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-top: 20px; page-break-after: avoid; }}
  h3 {{ font-size: 11pt; color: #0f172a; margin: 14px 0 4px; page-break-after: avoid; }}
  .subtitle {{ color: #475569; font-size: 9.5pt; margin: 2px 0; }}
  .pill {{ display: inline-block; background: #fef3c7; color: #92400e; padding: 1px 8px; border-radius: 99px; font-size: 8.5pt; font-weight: 600; }}
  .ok-box {{ background: #ecfdf5; border: 1px solid #10b981; color: #065f46; padding: 8px 12px; border-radius: 6px; font-size: 9.5pt; margin: 10px 0; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 8.8pt; margin: 10px 0; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }}
  th {{ background: #fef3c7; color: #78350f; }}
  code {{ font-family: 'Consolas', 'Courier New', monospace; font-size: 8.5pt; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }}
  pre {{ background: #0f172a; color: #e2e8f0; padding: 10px 12px; border-radius: 6px; font-family: 'Consolas', 'Courier New', monospace; font-size: 7.8pt; line-height: 1.38; overflow-x: auto; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }}
  .doc-block {{ page-break-inside: avoid; margin-bottom: 12px; }}
  .meta {{ font-size: 8.8pt; color: #475569; margin: 2px 0 6px; }}
  ul, ol {{ padding-left: 20px; }}
  li {{ margin-bottom: 4px; }}
</style>
</head>
<body>
  <div class="cover">
    <h1>Trabalho de Banco de Dados II — Parte 2: Migração para MongoDB</h1>
    <p class="subtitle"><strong>Aplicação:</strong> One Piece — Grand Line NoSQL Database (UNESP)</p>
    <p class="subtitle"><strong>Migração:</strong> PostgreSQL 16 (32 tabelas 3FN + 1 view) ➔ MongoDB 7 (9 coleções, 265 documentos)</p>
  </div>

  <h2>1. Processo de Migração, Ferramentas e Passos Utilizados</h2>
  <p>A migração do banco relacional <strong>PostgreSQL (Neon DB)</strong> para o banco orientado a documentos <strong>MongoDB</strong> foi executada por meio de um pipeline ETL automatizado e auditável em Python:</p>
  <ol>
    <li><strong>Ferramentas:</strong> Python 3.11+, <code>psycopg2-binary</code> (extração), <code>pymongo</code> + <code>dnspython</code> (carga, validação <code>$jsonSchema</code> e índices), Docker Compose (<code>mongo:7</code>), FastAPI + Uvicorn e Render.io + MongoDB Atlas.</li>
    <li><strong>Extração e Snapshot (<code>migration/inspect_pg.py</code>):</strong> Leitura do <code>information_schema</code> para inventariar as 32 tabelas, PKs, FKs, contagens e a view <code>vw_onepiecedle_characters</code>, gerando <code>pg_snapshot.json</code>.</li>
    <li><strong>Transformação Documental (<code>migration/migrate_pg_to_mongo.py</code>):</strong> Consolidação das 32 tabelas 3FN em 9 coleções NoSQL respeitando integralmente o MER, aplicando <em>Polymorphic Pattern</em>, <em>Embedding</em> e <em>Extended Reference Pattern</em>.</li>
    <li><strong>Carga, Validadores e Índices:</strong> Inserção dos 265 documentos, validação <code>$jsonSchema</code> na coleção <code>personagens</code> e criação de 10 índices (incluindo índices <code>$text</code> e compostos para as Buscas 1, 2 e 3).</li>
    <li><strong>Refatoração Full-Stack com Fallback Resiliente:</strong> O backend FastAPI foi migrado para PyMongo com conexão <em>Cloud-First</em> (MongoDB Atlas no Render.io) e fallback automático para MongoDB local (Docker/localhost), acompanhado de uma interface temática completa de <em>One Piece</em>.</li>
  </ol>

  <h2>2. Principais Dificuldades Encontradas</h2>
  <ul>
    <li><strong>Superar o anti-pattern 1:1 (32 tabelas ➔ 32 coleções):</strong> Replicar cada tabela como coleção isolada exigiria dezenas de <code>$lookup</code>. O equilíbrio entre <em>embedding</em> e catálogos mestres independentes foi essencial para performance e integridade.</li>
    <li><strong>Especialização e Herança 1:1:</strong> Superclasses (<code>Pessoa</code>, <code>Organizacao</code>, <code>Poneglyph</code>) com subclasses disjuntas foram unificadas via <em>Polymorphic Pattern</em> (campo discriminador + subdocumento <code>detalhes_tipo</code>).</li>
    <li><strong>Eliminação da View de 11 JOINs (<code>vw_onepiecedle_characters</code>):</strong> Ao embutir espécie, origem, frutas, títulos, armas, combate e cargos em <code>personagens</code>, o módulo Onepiecedle passou a realizar leitura direta por documento.</li>
    <li><strong>Tradução da Busca 3 (CTE + HAVING + 8 JOINs):</strong> Estruturada em um único <em>Aggregation Pipeline</em> usando <code>$unwind</code>, <code>$group</code> com captura condicional do Capitão (<code>$cond</code>) e <code>$match</code> pós-agrupamento.</li>
  </ul>

  <h2>3. Tabelas e Relações que Necessitaram de Grandes Mudanças</h2>
  <table>
    <thead><tr><th>Coleção MongoDB</th><th>Docs</th><th>Tabelas SQL Consolidadas (T1)</th><th>Estratégia NoSQL</th></tr></thead>
    <tbody>{''.join(rows_html)}</tbody>
  </table>

  <h2>4. Estrutura Final Representativa (1 Documento por Coleção)</h2>
  {''.join(docs_html)}

  <h2>5. Buscas do Trabalho 3 de BD 1 em MongoDB</h2>
  <div class="ok-box">
    <strong>Auditoria Automática PostgreSQL vs MongoDB (100% de Paridade):</strong>
    Busca 1: {cmp.get('busca1_match')} ({cmp.get('busca1_counts')}) &nbsp;|&nbsp;
    Busca 2: {cmp.get('busca2_match')} ({cmp.get('busca2_counts')}) &nbsp;|&nbsp;
    Busca 3: {cmp.get('busca3_match')} ({cmp.get('busca3_counts')})
  </div>

  <h3>Busca 1 — Shichibukai ordenados por recompensa (3 JOINs eliminados)</h3>
  <pre>{html.escape(BUSCA1_MQL)}</pre>

  <h3>Busca 2 — Marinheiros usuários de Akuma no Mi por patente (4 JOINs eliminados)</h3>
  <pre>{html.escape(BUSCA2_MQL)}</pre>

  <h3>Busca 3 — Bandos com soma de recompensas &gt; 1.000.000 Berries e dados do Capitão (CTE + 8 JOINs eliminados)</h3>
  <pre>{html.escape(BUSCA3_MQL)}</pre>

  <h2>6. Links do Projeto e Aplicação Hospedada</h2>
  <ul>
    <li><strong>Repositório GitHub (versão NoSQL/MongoDB):</strong> https://github.com/LuizGustavoD/BD-1</li>
    <li><strong>Aplicação Hospedada (Render.io + MongoDB Atlas):</strong> <em>(atualizar com a URL pública gerada no Render.io após o deploy)</em></li>
  </ul>
</body>
</html>"""


def main():
    md_path = DOCS_DIR / "relatorio_migracao_bd2.md"
    html_path = DOCS_DIR / "relatorio_migracao_bd2.html"
    pdf_path = DOCS_DIR / "relatorio_migracao_bd2.pdf"

    md_path.write_text(build_markdown(), encoding="utf-8")
    html_path.write_text(build_html(), encoding="utf-8")
    print(f"Markdown salvo em: {md_path}")
    print(f"HTML salvo em:     {html_path}")

    try:
        subprocess.run(
            [
                "google-chrome",
                "--headless",
                "--disable-gpu",
                "--no-sandbox",
                f"--print-to-pdf={pdf_path}",
                "--print-to-pdf-no-header",
                html_path.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        print(f"PDF gerado com sucesso em: {pdf_path} ({pdf_path.stat().st_size} bytes)")
    except Exception as exc:
        print(f"Aviso: não foi possível gerar PDF via Chrome headless: {exc}")


if __name__ == "__main__":
    main()
