from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException, Query
from src.database import get_db, serialize_bson
from src.models import CharacterCreateRequest, FruitCreateRequest

router = APIRouter(prefix="/encyclopedia", tags=["Enciclopédia Grand Line"])


@router.get("/characters")
def list_characters(
    search: Optional[str] = Query(None, description="Busca por nome, alcunha, fruta ou afiliação"),
    tipo: Optional[str] = Query(None, description="Pirata | Marinheiro | Revolucionario | Civil"),
    mar: Optional[str] = Query(None, description="Filtro por Mar de Origem"),
    fruta_tipo: Optional[str] = Query(None, description="Paramecia | Logia | Zoan | Nenhuma"),
    sort_by: str = Query("recompensa_desc", description="recompensa_desc | nome_asc | id_asc"),
):
    try:
        db = get_db()
        flt: Dict[str, Any] = {}

        if search and search.strip():
            rx = {"$regex": search.strip(), "$options": "i"}
            flt["$or"] = [
                {"nome": rx},
                {"alcunha": rx},
                {"afiliacao_principal": rx},
                {"akuma_no_mi.nome": rx},
                {"titulos.nome": rx},
            ]
        if tipo and tipo != "Todos":
            flt["tipos"] = tipo
        if mar and mar != "Todos":
            flt["origem.mar"] = mar
        if fruta_tipo and fruta_tipo != "Todos":
            if fruta_tipo == "Nenhuma":
                flt["akuma_no_mi"] = {"$size": 0}
            else:
                flt["akuma_no_mi.tipo"] = fruta_tipo

        sort_spec = [("recompensa", -1), ("nome", 1)]
        if sort_by == "nome_asc":
            sort_spec = [("nome", 1)]
        elif sort_by == "id_asc":
            sort_spec = [("id_pessoa", 1)]

        docs = list(db.personagens.find(flt).sort(sort_spec))
        return {"success": True, "total": len(docs), "items": serialize_bson(docs)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/characters/{person_id}")
def get_character_detail(person_id: int):
    try:
        db = get_db()
        doc = db.personagens.find_one({"id_pessoa": person_id})
        if not doc:
            raise HTTPException(status_code=404, detail="Personagem não encontrado no MongoDB.")
        return {"success": True, "character": serialize_bson(doc)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/characters")
def create_character(req: CharacterCreateRequest):
    """Recruta/cadastra um novo personagem diretamente na coleção 'personagens' do MongoDB."""
    try:
        db = get_db()
        last = db.personagens.find_one({}, sort=[("id_pessoa", -1)])
        next_id = int(last["id_pessoa"]) + 1 if last else 1

        detalhes_tipo: Dict[str, Any] = {}
        if req.tipo_pessoa == "Pirata":
            detalhes_tipo["pirata"] = {"recompensa": int(req.recompensa or 0)}
        elif req.tipo_pessoa == "Marinheiro":
            detalhes_tipo["marinheiro"] = {"patente": req.patente or "Recruta", "relevancia": "Ativo"}
        elif req.tipo_pessoa == "Revolucionario":
            detalhes_tipo["revolucionario"] = {"atividade": "Operações Secretas", "relevancia": "Ativo", "batalhao": "Grand Line"}
        else:
            detalhes_tipo["civil"] = {"familia": "Desconhecida", "trabalho": "Cidadão"}

        frutas: List[Dict[str, Any]] = []
        if req.fruta_nome and req.fruta_nome.strip():
            frutas.append({
                "id_akuma": None,
                "nome": req.fruta_nome.strip(),
                "tipo": req.fruta_tipo or "Paramecia",
                "poder": req.fruta_poder or "Poder especial de Akuma no Mi",
                "limitacoes": "Fraqueza à água do mar e Kairoseki",
            })

        cargos: List[Dict[str, Any]] = []
        if req.cargo_nome and req.cargo_nome.strip():
            cargos.append({
                "id_cargo": None,
                "nome": req.cargo_nome.strip(),
                "nivel_hierarquico": 1,
                "responsabilidades": "Membro registrado via painel NoSQL",
                "data_inicio": None,
                "organizacao_id": None,
                "organizacao_nome": req.afiliacao_principal,
                "organizacao_tipo": "Bando" if req.tipo_pessoa == "Pirata" else req.tipo_pessoa,
            })

        doc = {
            "_id": next_id,
            "id_pessoa": next_id,
            "nome": req.nome.strip(),
            "alcunha": req.alcunha.strip(),
            "genero": req.genero,
            "status": req.status,
            "foto_url": req.foto_url or "assets/luffy.png",
            "tipo_pessoa": req.tipo_pessoa,
            "tipos": [req.tipo_pessoa],
            "recompensa": int(req.recompensa or 0) if req.tipo_pessoa == "Pirata" else 0,
            "detalhes_tipo": detalhes_tipo,
            "especie": {"id_especie": None, "nome": req.especie_nome.strip() or "Humano", "habilidade": None},
            "origem": {"id_localizacao": None, "terra_natal": req.terra_natal.strip() or "East Blue", "tipo_local": "Ilha", "mar": req.mar},
            "afiliacao_principal": req.afiliacao_principal.strip() or "Independente",
            "tipo_afiliacao_principal": "Bando" if req.tipo_pessoa == "Pirata" else req.tipo_pessoa,
            "akuma_no_mi": frutas,
            "titulos": [{"id_titulo": None, "nome": t.strip()} for t in req.titulos if t.strip()],
            "armas": [{"id_arma": None, "nome": a.strip()} for a in req.armas if a.strip()],
            "sistemas_combate": [{"id_sistema": None, "nome_sistema": s.strip()} for s in req.sistemas_combate if s.strip()],
            "cargos": cargos,
            "jogavel_onepiecedle": True,
        }

        db.personagens.insert_one(doc)
        return {"success": True, "message": f"Personagem '{doc['nome']}' recrutado no MongoDB!", "character": serialize_bson(doc)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.delete("/characters/{person_id}")
def delete_character(person_id: int):
    try:
        db = get_db()
        res = db.personagens.delete_one({"id_pessoa": person_id})
        if res.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Personagem não encontrado.")
        return {"success": True, "message": f"Personagem #{person_id} removido do MongoDB."}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/fruits")
def list_fruits(
    search: Optional[str] = Query(None),
    tipo: Optional[str] = Query(None),
):
    try:
        db = get_db()
        flt: Dict[str, Any] = {}
        if search and search.strip():
            rx = {"$regex": search.strip(), "$options": "i"}
            flt["$or"] = [{"nome": rx}, {"poder": rx}, {"usuarios.nome": rx}]
        if tipo and tipo != "Todos":
            flt["tipo"] = tipo
        docs = list(db.akuma_no_mi.find(flt).sort([("tipo", 1), ("nome", 1)]))
        return {"success": True, "total": len(docs), "items": serialize_bson(docs)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/fruits")
def create_fruit(req: FruitCreateRequest):
    try:
        db = get_db()
        last = db.akuma_no_mi.find_one({}, sort=[("id_akuma", -1)])
        next_id = int(last["id_akuma"]) + 1 if last else 1
        doc = {
            "_id": next_id,
            "id_akuma": next_id,
            "nome": req.nome.strip(),
            "tipo": req.tipo,
            "poder": req.poder.strip(),
            "limitacoes": req.limitacoes.strip(),
            "usuarios": [],
        }
        db.akuma_no_mi.insert_one(doc)
        return {"success": True, "message": f"Akuma no Mi '{doc['nome']}' catalogada no MongoDB!", "fruit": serialize_bson(doc)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/world")
def get_world_catalogs():
    """Retorna Organizações, Navios, Poneglyphs, Locais, Arcos/Eventos e Sistemas de Combate."""
    try:
        db = get_db()
        return {
            "success": True,
            "organizacoes": serialize_bson(list(db.organizacoes.find().sort([("tipo", 1), ("nome", 1)]))),
            "navios": serialize_bson(list(db.navios.find().sort([("capacidade", -1)]))),
            "poneglyphs": serialize_bson(list(db.poneglyphs.find().sort([("relevancia_historica", -1)]))),
            "locais": serialize_bson(list(db.locais.find().sort([("mar", 1), ("nome", 1)]))),
            "arcos_eventos": serialize_bson(list(db.arcos_eventos.find().sort([("capitulo_inicio", 1)]))),
            "sistemas_combate": serialize_bson(list(db.sistemas_combate.find().sort([("nome_sistema", 1)]))),
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/compare")
def compare_characters(id1: int = Query(...), id2: int = Query(...)):
    """Arena Comparadora: compara atributos e poder de dois personagens lado a lado."""
    try:
        db = get_db()
        c1 = db.personagens.find_one({"id_pessoa": id1})
        c2 = db.personagens.find_one({"id_pessoa": id2})
        if not c1 or not c2:
            raise HTTPException(status_code=404, detail="Um ou ambos os personagens não foram encontrados.")
        return {
            "success": True,
            "fighter1": serialize_bson(c1),
            "fighter2": serialize_bson(c2),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
