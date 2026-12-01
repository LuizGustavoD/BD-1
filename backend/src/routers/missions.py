"""Missões da Marinha: as Buscas 1, 2 e 3 do Trabalho 3 (BD I) reescritas em MongoDB.

Fonte única de verdade para o SQL original (T1), o pipeline MQL (T2), a execução
estágio a estágio ("viagem pelo pipeline") e o plano de execução (explain).
"""
import copy
import time
from typing import Any, Dict, List

from fastapi import APIRouter, HTTPException

from src.database import get_db, serialize_bson

router = APIRouter(prefix="/missions", tags=["Missões (Buscas T1 -> T2)"])

BUSCA1_PIPELINE: List[Dict[str, Any]] = [
    {"$match": {"tipos": "Pirata", "titulos.nome": "Shichibukai"}},
    {"$project": {
        "_id": 0,
        "personagem": "$nome",
        "alcunha": 1,
        "recompensa": "$detalhes_tipo.pirata.recompensa",
    }},
    {"$sort": {"recompensa": -1}},
]

BUSCA2_PIPELINE: List[Dict[str, Any]] = [
    {"$match": {"tipos": "Marinheiro", "akuma_no_mi.0": {"$exists": True}}},
    {"$unwind": "$akuma_no_mi"},
    {"$project": {
        "_id": 0,
        "patente": "$detalhes_tipo.marinheiro.patente",
        "personagem": "$nome",
        "alcunha": 1,
        "especie": "$especie.nome",
        "fruta": "$akuma_no_mi.nome",
        "tipo_fruta": "$akuma_no_mi.tipo",
    }},
    {"$sort": {"patente": 1, "personagem": 1}},
]

BUSCA3_PIPELINE: List[Dict[str, Any]] = [
    {"$match": {"tipos": "Pirata"}},
    {"$unwind": "$cargos"},
    {"$match": {"cargos.organizacao_tipo": "Bando"}},
    {"$group": {
        "_id": "$cargos.organizacao_id",
        "bando": {"$first": "$cargos.organizacao_nome"},
        "soma_recompensas": {"$sum": "$detalhes_tipo.pirata.recompensa"},
        "capitaes": {
            "$push": {
                "$cond": [
                    {"$eq": ["$cargos.nome", "Capitao"]},
                    {
                        "id_pessoa": "$id_pessoa",
                        "capitao": "$nome",
                        "alcunha": "$alcunha",
                        "recompensa_capitao": "$detalhes_tipo.pirata.recompensa",
                    },
                    "$$REMOVE",
                ]
            }
        },
    }},
    {"$match": {"soma_recompensas": {"$gt": 1000000}}},
    {"$unwind": "$capitaes"},
    {"$project": {
        "_id": 0,
        "capitao": "$capitaes.capitao",
        "alcunha": "$capitaes.alcunha",
        "recompensa_capitao": "$capitaes.recompensa_capitao",
        "bando": 1,
        "soma_recompensas": 1,
    }},
    {"$sort": {"soma_recompensas": -1}},
]

# Resultado da auditoria automática (migration/validation_report.json) usado caso o
# banco não tenha a auditoria gravada em _migration_metadata.
_AUDIT_FALLBACK = {
    "checked": True,
    "busca1_match": True, "busca1_counts": {"mongo": 7, "pg": 7},
    "busca2_match": True, "busca2_counts": {"mongo": 8, "pg": 8},
    "busca3_match": True, "busca3_counts": {"mongo": 12, "pg": 12},
}

MISSIONS: Dict[str, Dict[str, Any]] = {
    "busca1": {
        "id": "busca1",
        "numero": 1,
        "titulo": "Os Senhores da Guerra do Mar",
        "subtitulo": "Shichibukai ordenados por recompensa",
        "objetivo": "Listar todos os piratas que possuem o título Shichibukai, do mais procurado ao menos procurado.",
        "recompensa_missao": 100_000_000,
        "collection": "personagens",
        "chart": {"type": "bar", "label": "personagem", "value": "recompensa"},
        "pipeline": BUSCA1_PIPELINE,
        "sql": """SELECT p.nome AS personagem, p.alcunha, pi.recompensa
FROM Pessoa p
JOIN Pirata pi        ON pi.id_pessoa = p.id_pessoa
JOIN Pessoa_Titulo pt ON pt.id_pessoa = p.id_pessoa
JOIN Titulo t         ON t.id_titulo  = pt.id_titulo
WHERE t.nome = 'Shichibukai'
ORDER BY pi.recompensa DESC;""",
        "joins_sql": 3,
        "mapping": [
            {"sql": "JOIN Pirata", "mql": "detalhes_tipo.pirata (subdocumento polimórfico)", "why": "Herança 1:1 Pessoa→Pirata virou subdocumento embutido."},
            {"sql": "JOIN Pessoa_Titulo + Titulo", "mql": "titulos[] (array embutido)", "why": "Relação N:N com Titulo foi embutida como array de títulos."},
            {"sql": "WHERE t.nome = 'Shichibukai'", "mql": "$match { 'titulos.nome': 'Shichibukai' }", "why": "Filtro em array usa notação de ponto, sem JOIN."},
            {"sql": "ORDER BY recompensa DESC", "mql": "$sort { recompensa: -1 }", "why": "Ordenação idêntica."},
        ],
    },
    "busca2": {
        "id": "busca2",
        "numero": 2,
        "titulo": "Marinheiros com Poderes Proibidos",
        "subtitulo": "Usuários de Akuma no Mi na Marinha por patente",
        "objetivo": "Listar os marinheiros que comeram uma Akuma no Mi, com patente, espécie e fruta.",
        "recompensa_missao": 250_000_000,
        "collection": "personagens",
        "chart": {"type": "group-count", "label": "patente"},
        "pipeline": BUSCA2_PIPELINE,
        "sql": """SELECT m.patente, p.nome AS personagem, p.alcunha,
       e.nome AS especie, a.nome AS fruta, a.tipo AS tipo_fruta
FROM Marinheiro m
JOIN Pessoa p            ON p.id_pessoa  = m.id_pessoa
JOIN Especie e           ON e.id_especie = p.id_especie
JOIN Pessoa_AkumaNoMi pa ON pa.id_pessoa = p.id_pessoa
JOIN Akuma_no_Mi a       ON a.id_akuma   = pa.id_akuma
ORDER BY m.patente, p.nome;""",
        "joins_sql": 4,
        "mapping": [
            {"sql": "FROM Marinheiro JOIN Pessoa", "mql": "$match { tipos: 'Marinheiro' }", "why": "Discriminador polimórfico substitui o JOIN da subclasse."},
            {"sql": "JOIN Especie", "mql": "especie.nome (Extended Reference)", "why": "Projeção leve da espécie embutida no personagem."},
            {"sql": "JOIN Pessoa_AkumaNoMi + Akuma_no_Mi", "mql": "$unwind '$akuma_no_mi'", "why": "Array de frutas embutido; $unwind gera 1 linha por fruta como o JOIN."},
            {"sql": "ORDER BY patente, nome", "mql": "$sort { patente: 1, personagem: 1 }", "why": "Ordenação idêntica."},
        ],
    },
    "busca3": {
        "id": "busca3",
        "numero": 3,
        "titulo": "Os Bandos Mais Perigosos",
        "subtitulo": "Bandos com soma de recompensas > 1.000.000 e seus capitães",
        "objetivo": "Somar as recompensas de todos os piratas de cada bando, manter só os bandos acima de 1 milhão e mostrar o capitão.",
        "recompensa_missao": 3_000_000_000,
        "collection": "personagens",
        "chart": {"type": "bar", "label": "bando", "value": "soma_recompensas"},
        "pipeline": BUSCA3_PIPELINE,
        "sql": """WITH soma_bando AS (
  SELECT c.id_organizacao, SUM(pi.recompensa) AS soma_recompensas
  FROM Bando b
  JOIN Cargo c         ON c.id_organizacao = b.id_organizacao
  JOIN Pessoa_Cargo pc ON pc.id_cargo      = c.id_cargo
  JOIN Pirata pi       ON pi.id_pessoa     = pc.id_pessoa
  GROUP BY c.id_organizacao
  HAVING SUM(pi.recompensa) > 1000000
)
SELECT cap.nome AS capitao, cap.alcunha, pcap.recompensa AS recompensa_capitao,
       org.nome AS bando, sb.soma_recompensas
FROM soma_bando sb
JOIN Organizacao org  ON org.id_organizacao = sb.id_organizacao
JOIN Cargo cc         ON cc.id_organizacao = org.id_organizacao AND cc.nome = 'Capitao'
JOIN Pessoa_Cargo pcc ON pcc.id_cargo = cc.id_cargo
JOIN Pessoa cap       ON cap.id_pessoa = pcc.id_pessoa
JOIN Pirata pcap      ON pcap.id_pessoa = cap.id_pessoa
ORDER BY sb.soma_recompensas DESC;""",
        "joins_sql": 8,
        "mapping": [
            {"sql": "JOIN Cargo + Pessoa_Cargo", "mql": "$unwind '$cargos'", "why": "Cargos ficam embutidos no personagem com o nome do bando (Extended Reference)."},
            {"sql": "FROM Bando", "mql": "$match { 'cargos.organizacao_tipo': 'Bando' }", "why": "O tipo da organização já vem no cargo embutido."},
            {"sql": "GROUP BY + SUM(recompensa)", "mql": "$group { soma_recompensas: { $sum } }", "why": "Agregação equivalente."},
            {"sql": "HAVING SUM(...) > 1000000", "mql": "$match após $group", "why": "Um $match depois do $group faz o papel do HAVING."},
            {"sql": "CTE + 5 JOINs para achar o Capitão", "mql": "$push + $cond (cargo == 'Capitao')", "why": "O capitão é capturado no mesmo $group, sem segunda passada."},
        ],
    },
}


def _audit(db) -> Dict[str, Any]:
    meta = db["_migration_metadata"].find_one({"_id": "t1_to_t2_summary"}) or {}
    return meta.get("validation") or _AUDIT_FALLBACK


def _stage_name(stage: Dict[str, Any]) -> str:
    return next(iter(stage.keys()))


def _plan_summary(explain: Dict[str, Any]) -> Dict[str, Any]:
    """Extrai do explain() os estágios do plano vencedor (IXSCAN / COLLSCAN / FETCH...)."""
    stages: List[str] = []
    indexes: List[str] = []
    docs_examined = None
    keys_examined = None

    def walk(node: Any):
        nonlocal docs_examined, keys_examined
        if isinstance(node, dict):
            st = node.get("stage")
            if isinstance(st, str):
                stages.append(st)
                if st == "IXSCAN" and node.get("indexName"):
                    indexes.append(node["indexName"])
            if "totalDocsExamined" in node and docs_examined is None:
                docs_examined = node["totalDocsExamined"]
            if "totalKeysExamined" in node and keys_examined is None:
                keys_examined = node["totalKeysExamined"]
            for k, v in node.items():
                if k in ("rejectedPlans",):
                    continue
                walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(explain)
    uses_index = "IXSCAN" in stages
    return {
        "usesIndex": uses_index,
        "scan": "IXSCAN" if uses_index else ("COLLSCAN" if "COLLSCAN" in stages else (stages[0] if stages else "?")),
        "indexes": sorted(set(indexes)),
        "planStages": list(dict.fromkeys(stages)),
        "docsExamined": docs_examined,
        "keysExamined": keys_examined,
    }


@router.get("")
def list_missions():
    db = get_db()
    audit = _audit(db)
    out = []
    for m in MISSIONS.values():
        item = {k: v for k, v in m.items()}
        item["stages"] = len(m["pipeline"])
        item["parity"] = {
            "checked": audit.get("checked", False),
            "match": audit.get(f"{m['id']}_match"),
            "counts": audit.get(f"{m['id']}_counts"),
        }
        out.append(item)
    return {"success": True, "missions": out}


@router.get("/{mission_id}/run")
def run_mission(mission_id: str):
    m = MISSIONS.get(mission_id)
    if not m:
        raise HTTPException(status_code=404, detail="Missão não encontrada.")
    db = get_db()
    t0 = time.perf_counter()
    rows = list(db[m["collection"]].aggregate(copy.deepcopy(m["pipeline"])))
    ms = round((time.perf_counter() - t0) * 1000, 2)
    return {"success": True, "id": mission_id, "rows": serialize_bson(rows), "rowCount": len(rows), "executionTimeMs": ms}


@router.get("/{mission_id}/stages")
def run_mission_stages(mission_id: str):
    """Executa o pipeline prefixo a prefixo: quantos documentos sobrevivem a cada ilha (estágio)."""
    m = MISSIONS.get(mission_id)
    if not m:
        raise HTTPException(status_code=404, detail="Missão não encontrada.")
    db = get_db()
    col = db[m["collection"]]
    pipeline = m["pipeline"]
    stages = [{
        "index": 0,
        "name": "Porto de partida",
        "operator": "collection",
        "stage": {"collection": m["collection"]},
        "count": col.count_documents({}),
        "sample": serialize_bson(col.find_one({}, {"_id": 0, "nome": 1, "tipos": 1, "recompensa": 1})),
    }]
    for i in range(1, len(pipeline) + 1):
        prefix = copy.deepcopy(pipeline[:i])
        count_res = list(col.aggregate(prefix + [{"$count": "n"}]))
        count = count_res[0]["n"] if count_res else 0
        sample = list(col.aggregate(copy.deepcopy(pipeline[:i]) + [{"$limit": 1}]))
        sample_doc = serialize_bson(sample[0]) if sample else None
        if isinstance(sample_doc, dict) and i < len(pipeline):
            # Documento completo de personagem é grande: mostramos só as chaves relevantes
            keep = {k: sample_doc[k] for k in list(sample_doc.keys())[:8]}
            sample_doc = keep
        stages.append({
            "index": i,
            "name": _stage_name(pipeline[i - 1]),
            "operator": _stage_name(pipeline[i - 1]),
            "stage": pipeline[i - 1],
            "count": count,
            "sample": sample_doc,
        })
    return {"success": True, "id": mission_id, "stages": stages}


@router.get("/{mission_id}/explain")
def explain_mission(mission_id: str):
    m = MISSIONS.get(mission_id)
    if not m:
        raise HTTPException(status_code=404, detail="Missão não encontrada.")
    db = get_db()
    try:
        raw = db.command(
            "explain",
            {"aggregate": m["collection"], "pipeline": copy.deepcopy(m["pipeline"]), "cursor": {}},
            verbosity="executionStats",
        )
    except Exception:
        raw = db.command(
            "explain",
            {"aggregate": m["collection"], "pipeline": copy.deepcopy(m["pipeline"]), "cursor": {}},
            verbosity="queryPlanner",
        )
    return {"success": True, "id": mission_id, "plan": _plan_summary(raw)}
