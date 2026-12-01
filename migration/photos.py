"""Fotos dos personagens.

Para dar foto a um personagem, salve a imagem em
    frontend/assets/characters/<slug>.(jpg|jpeg|png|webp)
onde <slug> é o nome em minúsculas com '_' no lugar de espaços/pontuação
(ex.: "Gol D. Roger" -> gol_d_roger.jpg, "Nico Robin" -> nico_robin.png).

Depois rode:  python migration/photos.py
O script atualiza `foto_url` na coleção `personagens` (Atlas via MONGODB_URI ou Mongo local).
O ETL (migrate_pg_to_mongo.py) usa a mesma regra ao recriar o banco.
"""
import os
import re
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
FOLDERS = [FRONTEND / "assets" / "characters", FRONTEND / "assets" / "captains"]
EXTS = (".jpg", ".jpeg", ".png", ".webp")
IMAGE_MAGIC = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n", b"RIFF")
# Nome no banco -> slug do arquivo, quando o arquivo não segue o nome completo
ALIASES = {"Trafalgar D. Water Law": "trafalgar_law"}


def slugify(nome: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", nome.lower()).strip("_")


def _is_image(path: Path) -> bool:
    head = path.read_bytes()[:12]
    return any(head.startswith(m) for m in IMAGE_MAGIC)


def photo_for(nome: str) -> Optional[str]:
    """Caminho relativo (assets/...) da foto do personagem, ou None se não houver arquivo."""
    slug = ALIASES.get(nome, slugify(nome))
    for folder in FOLDERS:
        for ext in EXTS:
            p = folder / f"{slug}{ext}"
            if p.is_file() and _is_image(p):
                return p.relative_to(FRONTEND).as_posix()
    return None


def main():
    from pymongo import MongoClient

    client, mode = None, None
    for mode, uri in (("cloud", os.getenv("MONGODB_URI", "").strip()),
                      ("local", os.getenv("MONGODB_LOCAL_URI", "mongodb://localhost:27017/onepiece").strip())):
        if not uri:
            continue
        try:
            client = MongoClient(uri, serverSelectionTimeoutMS=4000)
            client.admin.command("ping")
            break
        except Exception as exc:
            print(f"[fotos] falha no modo {mode}: {exc}")
            client = None
    if client is None:
        raise SystemExit("Nenhum MongoDB acessível.")
    db = client[os.getenv("MONGODB_DB_NAME", "onepiece")]
    com_foto, sem_foto = 0, []
    for doc in db.personagens.find({}, {"nome": 1, "foto_url": 1}):
        url = photo_for(doc["nome"])
        if url:
            com_foto += 1
            if doc.get("foto_url") != url:
                db.personagens.update_one({"_id": doc["_id"]}, {"$set": {"foto_url": url}})
        else:
            sem_foto.append(doc["nome"])
            # Sem arquivo: volta ao placeholder (a interface mostra uma silhueta)
            if doc.get("foto_url") != "assets/luffy.png" and doc["nome"] != "Monkey D. Luffy":
                db.personagens.update_one({"_id": doc["_id"]}, {"$set": {"foto_url": "assets/luffy.png"}})
    print(f"[fotos] banco: {mode} | com foto: {com_foto} | sem foto: {len(sem_foto)}")
    for nome in sem_foto:
        print(f"  - {nome} -> frontend/assets/characters/{ALIASES.get(nome, slugify(nome))}.jpg")


if __name__ == "__main__":
    main()
