from fastapi import APIRouter, HTTPException
from src.database import get_connection_info, get_db, serialize_bson
from src.models import KPIs, StatsResponse

router = APIRouter(prefix="/stats", tags=["Stats"])


@router.get("", response_model=StatsResponse)
def get_stats():
    try:
        db = get_db()
        conn_info = get_connection_info()

        # Busca 1 (Shichibukais ordenados por recompensa)
        busca1_rows = list(db.personagens.aggregate([
            {"$match": {"tipos": "Pirata", "titulos.nome": "Shichibukai"}},
            {"$project": {
                "_id": 0,
                "personagem": "$nome",
                "alcunha": 1,
                "recompensa": "$detalhes_tipo.pirata.recompensa",
            }},
            {"$sort": {"recompensa": -1}},
        ]))

        # Busca 2 (Marinheiros usuários de Akuma no Mi por patente)
        busca2_rows = list(db.personagens.aggregate([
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
        ]))

        # Busca 3 (Recompensas acumuladas por Bando > 1M + Capitão)
        busca3_rows = list(db.personagens.aggregate([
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
        ]))

        # Distribuição de Akuma no Mi por tipo
        akuma_dist_rows = list(db.akuma_no_mi.aggregate([
            {"$group": {"_id": "$tipo", "qtd": {"$sum": 1}}},
            {"$project": {"_id": 0, "tipo": "$_id", "qtd": 1}},
            {"$sort": {"qtd": -1}},
        ]))

        # Distribuição de Marinheiros com Fruta por Patente
        marine_dist_rows = list(db.personagens.aggregate([
            {"$match": {"tipos": "Marinheiro", "akuma_no_mi.0": {"$exists": True}}},
            {"$group": {"_id": "$detalhes_tipo.marinheiro.patente", "qtd": {"$sum": 1}}},
            {"$project": {"_id": 0, "patente": "$_id", "qtd": 1}},
            {"$sort": {"qtd": -1}},
        ]))

        # Distribuição por Facção (Tipo de Pessoa)
        faction_dist_rows = list(db.personagens.aggregate([
            {"$group": {"_id": "$tipo_pessoa", "qtd": {"$sum": 1}}},
            {"$project": {"_id": 0, "faccao": "$_id", "qtd": 1}},
            {"$sort": {"qtd": -1}},
        ]))

        # Distribuição por Mar de Origem
        sea_dist_rows = list(db.personagens.aggregate([
            {"$group": {"_id": "$origem.mar", "qtd": {"$sum": 1}}},
            {"$project": {"_id": 0, "mar": "$_id", "qtd": 1}},
            {"$sort": {"qtd": -1}},
        ]))

        # KPIs dinâmicos consultados no MongoDB
        total_pessoas = db.personagens.count_documents({})
        total_akuma = db.akuma_no_mi.count_documents({})

        user_collections = [
            c for c in db.list_collection_names()
            if not c.startswith("_") and not c.startswith("system.")
        ]
        total_colecoes = len(user_collections)
        total_documentos = sum(db[c].count_documents({}) for c in user_collections)

        max_bounty = busca3_rows[0]["soma_recompensas"] if busca3_rows else 0
        max_bando = busca3_rows[0]["bando"] if busca3_rows else ""

        # Capitães em Destaque (lidos diretamente da coleção personagens — 0 JOINs!)
        featured_captains = []
        for idx, b_row in enumerate(busca3_rows, start=1):
            cap_doc = db.personagens.find_one({"nome": b_row["capitao"]})
            if cap_doc:
                frutas = cap_doc.get("akuma_no_mi") or []
                primeira_fruta = frutas[0] if frutas else None
                titulos_str = " • ".join(t["nome"] for t in (cap_doc.get("titulos") or [])) or "Pirata"
                combate_str = ", ".join(s["nome_sistema"] for s in (cap_doc.get("sistemas_combate") or [])) or "Combate Pirata"
                featured_captains.append({
                    "id_pessoa": cap_doc["id_pessoa"],
                    "nome": cap_doc["nome"],
                    "alcunha": cap_doc.get("alcunha", ""),
                    "especie": (cap_doc.get("especie") or {}).get("nome", "Desconhecida"),
                    "mar": (cap_doc.get("origem") or {}).get("mar", "Desconhecido"),
                    "terra_natal": (cap_doc.get("origem") or {}).get("terra_natal", "Desconhecida"),
                    "foto_url": cap_doc.get("foto_url", "assets/luffy.png"),
                    "recompensa": cap_doc.get("recompensa", 0),
                    "fruta": primeira_fruta["nome"] if primeira_fruta else "Nenhuma",
                    "tipo_fruta": primeira_fruta["tipo"] if primeira_fruta else "Nenhuma",
                    "bando": b_row["bando"],
                    "cargo": "Capitão",
                    "titulos": titulos_str,
                    "sistemas_combate": combate_str,
                    "soma_recompensas_bando": b_row["soma_recompensas"],
                    "posicao_ranking": idx,
                })

        featured_captain = featured_captains[0] if featured_captains else None

        return StatsResponse(
            success=True,
            connection=conn_info,
            busca1=serialize_bson(busca1_rows),
            busca2=serialize_bson(busca2_rows),
            busca3=serialize_bson(busca3_rows),
            akumaDist=serialize_bson(akuma_dist_rows),
            marineDist=serialize_bson(marine_dist_rows),
            factionDist=serialize_bson(faction_dist_rows),
            seaDist=serialize_bson(sea_dist_rows),
            kpis=KPIs(
                totalPessoas=total_pessoas,
                totalAkuma=total_akuma,
                totalColecoes=total_colecoes,
                totalDocumentos=total_documentos,
                maxBandoBounty=str(max_bounty),
                maxBandoNome=str(max_bando),
                tabelasMigradas=32,
            ),
            featuredCaptain=featured_captain,
            featuredCaptains=featured_captains,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
