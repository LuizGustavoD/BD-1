import hashlib
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from src.database import get_db

router = APIRouter(prefix="/onepiecedle", tags=["Onepiecedle"])


class GuessRequest(BaseModel):
    target_id: int
    guess_id: Optional[int] = None
    guess_name: Optional[str] = None


def _to_game_view(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Extrai os atributos do jogo diretamente do documento rico do MongoDB (sem VIEW nem JOINs!)."""
    frutas = doc.get("akuma_no_mi") or []
    primeira_fruta = frutas[0] if frutas else None
    return {
        "id_pessoa": doc["id_pessoa"],
        "nome": doc["nome"],
        "alcunha": doc.get("alcunha") or "",
        "genero": doc.get("genero") or "Desconhecido",
        "especie": (doc.get("especie") or {}).get("nome", "Desconhecida"),
        "mar": (doc.get("origem") or {}).get("mar", "Desconhecido"),
        "terra_natal": (doc.get("origem") or {}).get("terra_natal", "Desconhecida"),
        "recompensa": int(doc.get("recompensa") or 0),
        "tipo_fruta": primeira_fruta["tipo"] if primeira_fruta else "Nenhuma",
        "fruta": primeira_fruta["nome"] if primeira_fruta else "Nenhuma",
        "poder_fruta": primeira_fruta["poder"] if primeira_fruta else "Não possui poder de Akuma no Mi",
        "afiliacao": doc.get("afiliacao_principal") or "Independente",
        "tipo_afiliacao": doc.get("tipo_afiliacao_principal") or "Civil",
        "foto_url": doc.get("foto_url") or "assets/luffy.png",
    }


@router.get("/characters")
def list_characters():
    """Retorna a lista de todos os personagens jogáveis para busca e autocomplete."""
    try:
        db = get_db()
        docs = db.personagens.find({"jogavel_onepiecedle": True}).sort("nome", 1)
        return [
            {
                "id_pessoa": d["id_pessoa"],
                "nome": d["nome"],
                "alcunha": d.get("alcunha") or "",
                "genero": d.get("genero") or "",
                "especie": (d.get("especie") or {}).get("nome", ""),
                "mar": (d.get("origem") or {}).get("mar", ""),
                "afiliacao": d.get("afiliacao_principal") or "",
                "foto_url": d.get("foto_url") or "assets/luffy.png",
            }
            for d in docs
        ]
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/daily")
def get_daily_target():
    """Gera deterministicamente o personagem secreto do dia (horário de Brasília UTC-3)."""
    today_str = datetime.now(timezone(timedelta(hours=-3))).strftime("%Y-%m-%d")
    try:
        db = get_db()
        all_ids = [
            d["id_pessoa"]
            for d in db.personagens.find({"jogavel_onepiecedle": True}, {"id_pessoa": 1}).sort("id_pessoa", 1)
        ]
        if not all_ids:
            raise HTTPException(status_code=404, detail="Nenhum personagem cadastrado.")

        hash_val = int(hashlib.sha256(today_str.encode()).hexdigest(), 16)
        target_id = all_ids[hash_val % len(all_ids)]

        return {
            "target_id": target_id,
            "mode": "daily",
            "date": today_str,
            "total_characters": len(all_ids),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/random")
def get_random_target():
    """Sorteia um personagem aleatório usando o operador nativo $sample do MongoDB."""
    try:
        db = get_db()
        sample = list(db.personagens.aggregate([
            {"$match": {"jogavel_onepiecedle": True}},
            {"$sample": {"size": 1}},
            {"$project": {"id_pessoa": 1}},
        ]))
        if not sample:
            raise HTTPException(status_code=404, detail="Nenhum personagem cadastrado.")
        return {"target_id": sample[0]["id_pessoa"], "mode": "random"}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/fruit-challenge")
def get_fruit_challenge():
    """Novo modo: sorteia um personagem com Akuma no Mi para o desafio 'Quem possui esta Fruta?'."""
    try:
        db = get_db()
        sample = list(db.personagens.aggregate([
            {"$match": {"jogavel_onepiecedle": True, "akuma_no_mi.0": {"$exists": True}}},
            {"$sample": {"size": 1}},
        ]))
        if not sample:
            raise HTTPException(status_code=404, detail="Nenhum usuário de Akuma no Mi encontrado.")
        doc = sample[0]
        fruta = doc["akuma_no_mi"][0]
        return {
            "success": True,
            "target_id": doc["id_pessoa"],
            "mode": "fruit",
            "clue": {
                "fruta_nome": fruta["nome"],
                "fruta_tipo": fruta["tipo"],
                "fruta_poder": fruta["poder"],
                "alcunha": doc.get("alcunha") or "Sem alcunha oficial",
            },
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/guess")
def submit_guess(req: GuessRequest):
    """Compara o palpite do jogador com o personagem secreto direto dos documentos MongoDB."""
    try:
        db = get_db()
        target_doc = db.personagens.find_one({"id_pessoa": req.target_id})
        if not target_doc:
            raise HTTPException(status_code=404, detail="Personagem secreto não encontrado.")
        target = _to_game_view(target_doc)

        if req.guess_id is not None:
            guess_doc = db.personagens.find_one({"id_pessoa": req.guess_id})
        elif req.guess_name:
            guess_doc = db.personagens.find_one(
                {"nome": {"$regex": f"^{req.guess_name.strip()}$", "$options": "i"}}
            )
        else:
            raise HTTPException(status_code=400, detail="Identificador do palpite não fornecido.")

        if not guess_doc:
            raise HTTPException(status_code=404, detail="Personagem palpitado não encontrado no MongoDB.")
        guess = _to_game_view(guess_doc)

        is_correct = guess["id_pessoa"] == target["id_pessoa"]
        gender_status = "correct" if guess["genero"] == target["genero"] else "wrong"
        species_status = "correct" if guess["especie"] == target["especie"] else "wrong"

        if guess["afiliacao"] == target["afiliacao"]:
            affiliation_status = "correct"
        elif guess["tipo_afiliacao"] and guess["tipo_afiliacao"] == target["tipo_afiliacao"]:
            affiliation_status = "partial"
        else:
            affiliation_status = "wrong"

        if guess["tipo_fruta"] == target["tipo_fruta"]:
            fruit_status = "correct"
        elif guess["tipo_fruta"] != "Nenhuma" and target["tipo_fruta"] != "Nenhuma":
            fruit_status = "partial"
        else:
            fruit_status = "wrong"

        sea_status = "correct" if guess["mar"] == target["mar"] else "wrong"

        guess_bounty = int(guess["recompensa"])
        target_bounty = int(target["recompensa"])
        if guess_bounty == target_bounty:
            bounty_status, bounty_dir = "correct", "equal"
        elif target_bounty > guess_bounty:
            bounty_status, bounty_dir = "wrong", "higher"
        else:
            bounty_status, bounty_dir = "wrong", "lower"

        comparison = {
            "name": {"value": guess["nome"], "alcunha": guess["alcunha"], "status": "correct" if is_correct else "wrong"},
            "gender": {"value": guess["genero"], "status": gender_status},
            "species": {"value": guess["especie"], "status": species_status},
            "affiliation": {"value": guess["afiliacao"], "status": affiliation_status},
            "fruit_type": {"value": guess["tipo_fruta"], "status": fruit_status},
            "sea": {"value": guess["mar"], "status": sea_status},
            "bounty": {"value": guess_bounty, "status": bounty_status, "direction": bounty_dir},
        }

        return {
            "success": True,
            "is_correct": is_correct,
            "guess": guess,
            "comparison": comparison,
            "target_revealed": target if is_correct else None,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/hint/{target_id}")
def get_character_hints(target_id: int):
    """Retorna pistas progressivas lidas em uma única operação find_one no MongoDB."""
    try:
        db = get_db()
        doc = db.personagens.find_one({"id_pessoa": target_id})
        if not doc:
            raise HTTPException(status_code=404, detail="Personagem secreto não encontrado.")

        sistemas = ", ".join(s["nome_sistema"] for s in (doc.get("sistemas_combate") or [])) or "Combate convencional"
        armas = ", ".join(a["nome"] for a in (doc.get("armas") or [])) or "Nenhuma arma registrada"
        frutas = doc.get("akuma_no_mi") or []
        poder_fruta = frutas[0]["poder"] if frutas else "Não possui poder de Akuma no Mi"
        origem = doc.get("origem") or {}
        alcunha = doc.get("alcunha") or "Sem alcunha registrada"

        return {
            "success": True,
            "hints": [
                {
                    "level": 1,
                    "title": "Dica 1 — Combate & Armas",
                    "text": f"Estilo/Haki: {sistemas} | Arma: {armas}",
                },
                {
                    "level": 2,
                    "title": "Dica 2 — Terra Natal & Poder da Fruta",
                    "text": f"Origem: {origem.get('terra_natal', '?')} ({origem.get('mar', '?')}) | Poder: {poder_fruta}",
                },
                {
                    "level": 3,
                    "title": "Dica 3 — Alcunha Oficial",
                    "text": f"Conhecido nos mares como: \"{alcunha}\"",
                },
            ],
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
