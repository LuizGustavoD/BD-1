"""Baixa os retratos oficiais dos personagens da One Piece Wiki (onepiece.fandom.com).

Uso:  python migration/fetch_photos.py      (depois: python migration/photos.py)

As imagens vão para frontend/assets/characters/<slug>.<ext>. A CDN de imagens da wiki
só responde quando a requisição informa a própria wiki como Referer; o script envia esse
cabeçalho. Use apenas para este projeto acadêmico e mantenha o crédito à One Piece Wiki.
"""
import json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend/assets/characters"; OUT.mkdir(parents=True, exist_ok=True)
UA = {"User-Agent": "GrandLineDB-school-project/1.0", "Referer": "https://onepiece.fandom.com/"}
# nome no banco -> título na One Piece Wiki (None = personagem original do grupo, sem imagem oficial)
WIKI = {
 "Curly Dadan":"Curly Dadan","Makino":"Makino","Benn Beckman":"Benn Beckman","Kaya":"Kaya","Usopp":"Usopp",
 "Milo Rask":None,"Dorric Vex":None,"Nami":"Nami","Zeff":"Zeff","Tashigi":"Tashigi","Smoker":"Smoker",
 "Hana Sakai":None,"Gorou Tanaka":None,"Mohji":"Mohji","Roronoa Zoro":"Roronoa Zoro","Dr. Kureha":"Kureha",
 "Tony Tony Chopper":"Tony Tony Chopper","Nefertari Vivi":"Nefertari Vivi","Hina":"Hina","Daz Bonez":"Daz Bonez",
 "Tom":"Tom","Iceburg":"Iceburg","Franky":"Franky","Nico Robin":"Nico Robin","Helmeppo":"Helmeppo","Koby":"Koby",
 "Onigumo":"Onigumo","Monkey D. Garp":"Monkey D. Garp","Sengoku":"Sengoku","Borsalino":"Borsalino","Sakazuki":"Sakazuki",
 "Portgas D. Ace":"Portgas D. Ace","Marco":"Marco","Jesus Burgess":"Jesus Burgess","Boa Sandersonia":"Boa Sandersonia",
 "Kuzan":"Kuzan","Dracule Mihawk":"Dracule Mihawk","Brook":"Brook","Shirahoshi":"Shirahoshi","Jinbe":"Jinbe",
 "Issho":"Issho","Trebol":"Trebol","Charlotte Katakuri":"Charlotte Katakuri","Vinsmoke Sanji":"Sanji","Bepo":"Bepo",
 "Kozuki Momonosuke":"Kozuki Momonosuke","King":"King","Hack":"Hack","Koala":"Koala","Karasu":"Karasu",
 "Lindbergh":"Lindbergh","Morley":"Morley","Belo Betty":"Belo Betty","Inazuma":"Inazuma","Emporio Ivankov":"Emporio Ivankov",
 "Sabo":"Sabo","Monkey D. Dragon":"Monkey D. Dragon","Rob Lucci":"Rob Lucci","Kaku":"Kaku","Gol D. Roger":"Gol D. Roger",
 "Killer":"Killer","Saint Jaygarcia Saturn":"Jaygarcia Saturn",
}
titles = [t for t in WIKI.values() if t]
thumbs = {}
for i in range(0, len(titles), 40):
    q = urllib.parse.urlencode({"action":"query","titles":"|".join(titles[i:i+40]),"prop":"pageimages","pithumbsize":"400","format":"json","redirects":"1"})
    data = json.load(urllib.request.urlopen(urllib.request.Request(f"https://onepiece.fandom.com/api.php?{q}", headers=UA), timeout=30))
    alias = {n["to"]: n["from"] for n in data["query"].get("normalized", [])}
    redir = {r["to"]: r["from"] for r in data["query"].get("redirects", [])}
    for p in data["query"]["pages"].values():
        t = p.get("title"); t = redir.get(t, t); t = alias.get(t, t)
        if "thumbnail" in p: thumbs[t] = p["thumbnail"]["source"]
mapping, missing = {}, []
for nome, title in WIKI.items():
    url = thumbs.get(title) if title else None
    if not url: missing.append(nome); continue
    raw = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()
    ext = "png" if raw[:8] == b"\x89PNG\r\n\x1a\n" else "jpg" if raw[:3] == b"\xff\xd8\xff" else "webp" if raw[8:12] == b"WEBP" else None
    if not ext: missing.append(nome + " (formato inválido)"); continue
    slug = re.sub(r"[^a-z0-9]+", "_", nome.lower()).strip("_")
    (OUT / f"{slug}.{ext}").write_bytes(raw)
    mapping[nome] = f"assets/characters/{slug}.{ext}"
    time.sleep(0.15)
print(f"[fotos] baixadas: {len(mapping)} | sem imagem oficial: {missing}")
print("Agora rode: python migration/photos.py  (atualiza foto_url no MongoDB)")
