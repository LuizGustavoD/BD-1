from fastapi import APIRouter, HTTPException
from src.database import get_connection_info, get_db, serialize_bson

router = APIRouter(prefix="/schema", tags=["NoSQL Schema & Migration"])


@router.get("")
def get_nosql_schema():
    """Inspeciona ao vivo as coleções do MongoDB, seus índices, validadores e mapa de migração T1 -> T2."""
    try:
        db = get_db()
        meta = db["_migration_metadata"].find_one({"_id": "t1_to_t2_summary"}) or {}
        collections_map = meta.get("collections_map") or {}

        col_infos = db.list_collections()
        collections = []
        total_docs = 0

        for info in sorted(col_infos, key=lambda c: c["name"]):
            name = info["name"]
            if name.startswith("_") or name.startswith("system."):
                continue

            col = db[name]
            count = col.count_documents({})
            total_docs += count
            sample = col.find_one({})
            indexes_raw = col.index_information()
            indexes = [
                {
                    "name": idx_name,
                    "keys": [f"{k} ({v})" for k, v in idx_data.get("key", [])],
                    "unique": bool(idx_data.get("unique", False)),
                }
                for idx_name, idx_data in indexes_raw.items()
            ]
            validator = (info.get("options") or {}).get("validator")
            has_validator = bool(validator)
            mig_meta = collections_map.get(name, {})

            collections.append({
                "name": name,
                "documentCount": count,
                "indexes": indexes,
                "hasSchemaValidator": has_validator,
                "validator": serialize_bson(validator) if validator else None,
                "origemSql": mig_meta.get("origem_sql", []),
                "estrategia": mig_meta.get("estrategia", "Coleção orientada a documentos"),
                "descricao": mig_meta.get("descricao", ""),
                "sampleDocument": serialize_bson(sample),
            })

        return {
            "success": True,
            "connection": get_connection_info(),
            "summary": {
                "sourceEngine": meta.get("source_engine", "PostgreSQL 16 (Neon DB)"),
                "targetEngine": meta.get("target_engine", "MongoDB 7"),
                "sourceTablesCount": meta.get("source_tables_count", 32),
                "sourceViewsCount": meta.get("source_views_count", 1),
                "targetCollectionsCount": len(collections),
                "totalDocuments": total_docs,
                "migratedAt": meta.get("migrated_at"),
            },
            "collections": collections,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
