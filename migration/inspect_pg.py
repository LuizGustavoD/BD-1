"""Inspeciona o esquema completo do PostgreSQL (Neon DB) e exporta um snapshot JSON."""
import json
import os
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
import psycopg2
import psycopg2.extras

# URL do PostgreSQL (Neon) do T1: defina PG_DATABASE_URL no ambiente. Nunca coloque credenciais no código.
DEFAULT_PG_URL = os.getenv("PG_DATABASE_URL", "")


def json_serializer(obj):
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, Decimal):
        return int(obj) if obj == int(obj) else float(obj)
    return str(obj)


def main():
    pg_url = os.getenv("PG_DATABASE_URL", DEFAULT_PG_URL)
    if not pg_url:
        raise SystemExit("Defina PG_DATABASE_URL com a connection string do PostgreSQL (Neon).")
    conn = psycopg2.connect(pg_url)
    cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

    # 1. Listar todas as tabelas base
    cur.execute("""
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ORDER BY table_name;
    """)
    tables = [r["table_name"] for r in cur.fetchall()]

    # 2. Listar views
    cur.execute("""
        SELECT table_name, view_definition
        FROM information_schema.views
        WHERE table_schema = 'public'
        ORDER BY table_name;
    """)
    views = [dict(r) for r in cur.fetchall()]

    # 3. Colunas, PKs e FKs de cada tabela
    schema_info = {}
    snapshot = {}

    for tbl in tables:
        cur.execute("""
            SELECT column_name, data_type, is_nullable
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = %s
            ORDER BY ordinal_position;
        """, (tbl,))
        cols = [dict(r) for r in cur.fetchall()]

        cur.execute("""
            SELECT kcu.column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
            WHERE tc.constraint_type = 'PRIMARY KEY'
              AND tc.table_schema = 'public'
              AND tc.table_name = %s
            ORDER BY kcu.ordinal_position;
        """, (tbl,))
        pks = [r["column_name"] for r in cur.fetchall()]

        cur.execute("""
            SELECT kcu.column_name, ccu.table_name AS foreign_table, ccu.column_name AS foreign_column
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
            JOIN information_schema.constraint_column_usage ccu
              ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
            WHERE tc.constraint_type = 'FOREIGN KEY'
              AND tc.table_schema = 'public'
              AND tc.table_name = %s;
        """, (tbl,))
        fks = [dict(r) for r in cur.fetchall()]

        cur.execute(f'SELECT * FROM "{tbl}";')
        rows = [dict(r) for r in cur.fetchall()]

        schema_info[tbl] = {
            "columns": cols,
            "primary_keys": pks,
            "foreign_keys": fks,
            "row_count": len(rows),
        }
        snapshot[tbl] = rows

    # Salvar snapshot e metadados
    out_dir = Path(__file__).resolve().parent
    (out_dir / "pg_schema_info.json").write_text(
        json.dumps({"tables": schema_info, "views": views}, indent=2, ensure_ascii=False, default=json_serializer),
        encoding="utf-8",
    )
    (out_dir / "pg_snapshot.json").write_text(
        json.dumps(snapshot, indent=2, ensure_ascii=False, default=json_serializer),
        encoding="utf-8",
    )

    print(f"=== {len(tables)} TABELAS ENCONTRADAS ===")
    for tbl in tables:
        info = schema_info[tbl]
        fk_str = ", ".join(f"{fk['column_name']}->{fk['foreign_table']}" for fk in info["foreign_keys"])
        print(f"- {tbl:<28} rows={info['row_count']:<4} PK={info['primary_keys']}  FK=[{fk_str}]")

    print(f"\n=== {len(views)} VIEWS ENCONTRADAS ===")
    for v in views:
        print(f"- {v['table_name']}")

    cur.close()
    conn.close()


if __name__ == "__main__":
    main()
