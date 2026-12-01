import time
from typing import Any, Dict, List
from fastapi import APIRouter
from src.database import get_db, serialize_bson
from src.models import MongoQueryRequest, MongoQueryResponse

router = APIRouter(prefix="/query", tags=["MongoDB Console"])


def _flatten_for_table(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Formata campos aninhados de forma legível para exibição tabular no Console MQL."""
    flat: Dict[str, Any] = {}
    for k, v in doc.items():
        if isinstance(v, list):
            if not v:
                flat[k] = "—"
            elif isinstance(v[0], dict):
                labels = [
                    str(item.get("nome") or item.get("nome_sistema") or item.get("organizacao_nome") or item)
                    for item in v
                ]
                flat[k] = ", ".join(labels)
            else:
                flat[k] = ", ".join(str(x) for x in v)
        elif isinstance(v, dict):
            if "nome" in v:
                flat[k] = v["nome"]
            elif "terra_natal" in v:
                flat[k] = f"{v.get('terra_natal')} ({v.get('mar', '')})"
            else:
                parts = [f"{sk}: {sv}" for sk, sv in v.items() if sv is not None]
                flat[k] = " | ".join(parts[:3])
        else:
            flat[k] = v
    return flat


@router.post("", response_model=MongoQueryResponse)
def execute_mongo_query(req: MongoQueryRequest):
    if not req.collection or not req.collection.strip():
        return MongoQueryResponse(
            success=False,
            error="Nome da coleção MongoDB não fornecido.",
        )

    col_name = req.collection.strip()
    if col_name.startswith("system."):
        return MongoQueryResponse(
            success=False,
            error="Acesso direto a coleções de sistema não é permitido.",
        )

    op = (req.operation or "find").strip()
    start_time = time.perf_counter()

    try:
        db = get_db()
        col = db[col_name]

        if op == "find":
            flt = req.filter or {}
            proj = req.projection if req.projection else None
            cursor = col.find(flt, proj)
            if req.sort:
                cursor = cursor.sort(list(req.sort.items()))
            limit = max(1, min(int(req.limit or 100), 500))
            docs = serialize_bson(list(cursor.limit(limit)))
            duration_ms = round((time.perf_counter() - start_time) * 1000)

            rows = [_flatten_for_table(d) for d in docs]
            columns: List[str] = []
            for r in rows:
                for k in r.keys():
                    if k not in columns:
                        columns.append(k)

            return MongoQueryResponse(
                success=True,
                operation="find",
                collection=col_name,
                columns=columns,
                rows=rows,
                rawDocuments=docs,
                rowCount=len(docs),
                executionTimeMs=duration_ms,
                message=f"{len(docs)} documento(s) encontrado(s) em '{col_name}'.",
            )

        if op == "aggregate":
            pipeline = req.pipeline or []
            if not isinstance(pipeline, list):
                return MongoQueryResponse(success=False, error="O campo 'pipeline' deve ser uma lista JSON de estágios.")
            docs = serialize_bson(list(col.aggregate(pipeline)))
            duration_ms = round((time.perf_counter() - start_time) * 1000)

            rows = [_flatten_for_table(d) for d in docs]
            columns = []
            for r in rows:
                for k in r.keys():
                    if k not in columns:
                        columns.append(k)

            return MongoQueryResponse(
                success=True,
                operation="aggregate",
                collection=col_name,
                columns=columns,
                rows=rows,
                rawDocuments=docs,
                rowCount=len(docs),
                executionTimeMs=duration_ms,
                message=f"Pipeline de agregação retornou {len(docs)} documento(s) de '{col_name}'.",
            )

        if op == "insertOne":
            if not req.document or not isinstance(req.document, dict):
                return MongoQueryResponse(success=False, error="Forneça um objeto JSON válido em 'document'.")
            res = col.insert_one(dict(req.document))
            duration_ms = round((time.perf_counter() - start_time) * 1000)
            inserted = serialize_bson(col.find_one({"_id": res.inserted_id}) or {"_id": res.inserted_id})
            return MongoQueryResponse(
                success=True,
                operation="insertOne",
                collection=col_name,
                columns=list(inserted.keys()),
                rows=[_flatten_for_table(inserted)],
                rawDocuments=[inserted],
                rowCount=1,
                executionTimeMs=duration_ms,
                message=f"Documento inserido com _id={inserted.get('_id')} em '{col_name}'.",
            )

        if op == "updateOne":
            if not req.filter or not req.update:
                return MongoQueryResponse(success=False, error="Forneça 'filter' e 'update' (ex: {\"$set\": {...}}).")
            res = col.update_one(req.filter, req.update)
            duration_ms = round((time.perf_counter() - start_time) * 1000)
            return MongoQueryResponse(
                success=True,
                operation="updateOne",
                collection=col_name,
                rowCount=res.modified_count,
                executionTimeMs=duration_ms,
                message=f"Matched: {res.matched_count} | Modificados: {res.modified_count} em '{col_name}'.",
            )

        if op == "deleteOne":
            if not req.filter:
                return MongoQueryResponse(success=False, error="Forneça um 'filter' não vazio para deleteOne.")
            res = col.delete_one(req.filter)
            duration_ms = round((time.perf_counter() - start_time) * 1000)
            return MongoQueryResponse(
                success=True,
                operation="deleteOne",
                collection=col_name,
                rowCount=res.deleted_count,
                executionTimeMs=duration_ms,
                message=f"{res.deleted_count} documento(s) removido(s) de '{col_name}'.",
            )

        return MongoQueryResponse(
            success=False,
            error=f"Operação '{op}' não suportada. Use: find, aggregate, insertOne, updateOne ou deleteOne.",
        )

    except Exception as exc:
        duration_ms = round((time.perf_counter() - start_time) * 1000)
        return MongoQueryResponse(
            success=False,
            operation=op,
            collection=col_name,
            error=str(exc),
            executionTimeMs=duration_ms,
        )
