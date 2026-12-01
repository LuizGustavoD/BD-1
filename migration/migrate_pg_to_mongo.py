"""
ETL Completo: PostgreSQL (32 tabelas 3FN) -> MongoDB (9 coleções orientadas a documentos).

Funcionalidades:
1. Lê o snapshot extraído do PostgreSQL (migration/pg_snapshot.json) ou conecta ao Neon DB.
2. Remodela todas as 32 tabelas 3FN em 9 coleções MongoDB coesas (0% perda de dados).
3. Aplica validação de esquema ($jsonSchema) e cria índices otimizados (texto + compostos).
4. Valida os resultados das Buscas 1, 2 e 3 no MongoDB contra os resultados originais do PostgreSQL.
5. Exporta 1 documento representativo por coleção (migration/sample_documents.json) para o relatório PDF.
"""
import json
import os
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import psycopg2
import psycopg2.extras
from pymongo import ASCENDING, DESCENDING, TEXT, MongoClient

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))
from photos import photo_for  # noqa: E402  (fotos em frontend/assets/characters)
SNAPSHOT_PATH = BASE_DIR / "pg_snapshot.json"
SAMPLES_PATH = BASE_DIR / "sample_documents.json"
VALIDATION_PATH = BASE_DIR / "validation_report.json"

# URL do PostgreSQL (Neon) do T1: defina PG_DATABASE_URL no ambiente. Nunca coloque credenciais no código.
DEFAULT_PG_URL = os.getenv("PG_DATABASE_URL", "")

# Mapa oficial de consolidação 32 tabelas 3FN -> 9 coleções MongoDB
MIGRATION_MAP = {
    "personagens": {
        "origem_sql": [
            "pessoa", "pirata", "marinheiro", "revolucionario", "civil",
            "pessoa_akumanomi", "pessoa_arma", "pessoa_cargo",
            "pessoa_sistema_combate", "pessoa_titulo"
        ],
        "estrategia": "Polymorphic Pattern (herança 1:1) + Embedding (N:N) + Extended Reference (espécie, origem, fruta, organização)",
        "descricao": "Documento central de cada personagem contendo perfil, especialização, recompensas, frutas, cargos, títulos, armas e sistemas de combate."
    },
    "organizacoes": {
        "origem_sql": [
            "organizacao", "bando", "marinha", "governo_mundial",
            "exercito_revolucionario", "cargo", "tripulacao"
        ],
        "estrategia": "Polymorphic Pattern (subclasses 1:1) + Embedding 1:N (cargos e tripulações)",
        "descricao": "Todas as facções do mundo de One Piece com seus cargos hierárquicos e tripulações vinculadas."
    },
    "akuma_no_mi": {
        "origem_sql": ["akuma_no_mi"],
        "estrategia": "Catálogo Mestre + Extended Reference de usuários",
        "descricao": "Catálogo completo das Frutas do Diabo (Paramecia, Logia, Zoan) com referência rápida aos usuários atuais."
    },
    "navios": {
        "origem_sql": ["navio"],
        "estrategia": "Catálogo Mestre + referência à tripulação/bando",
        "descricao": "Embarcações da Grand Line com capacidade, estado atual e vínculo com tripulação."
    },
    "locais": {
        "origem_sql": ["localizacao", "artefato"],
        "estrategia": "Embedding 1:N (artefatos embutidos na localização)",
        "descricao": "Ilhas, reinos e mares do mundo de One Piece com artefatos históricos associados."
    },
    "poneglyphs": {
        "origem_sql": ["poneglyph", "historico", "rota", "localizacao_poneglyph"],
        "estrategia": "Polymorphic Pattern (Histórico / Rota) + Embedding N:N (localizações)",
        "descricao": "Pedras indestrutíveis do Século Perdido e Road Poneglyphs com histórico de localizações."
    },
    "arcos_eventos": {
        "origem_sql": ["arco", "evento"],
        "estrategia": "Embedding 1:N (eventos embutidos no arco narrativo)",
        "descricao": "Linha do tempo dos arcos de One Piece e seus eventos marcantes com localização."
    },
    "sistemas_combate": {
        "origem_sql": ["sistema_combate", "tecnica"],
        "estrategia": "Embedding 1:N (técnicas embutidas no sistema de combate)",
        "descricao": "Sistemas de luta (Haki, Rokushiki, Santoryu, etc.) com suas técnicas catalogadas."
    },
    "catalogos_dominio": {
        "origem_sql": ["especie", "arma", "titulo"],
        "estrategia": "Single Collection / Bucket Pattern para catálogos auxiliares",
        "descricao": "Catálogos mestres de Espécies, Armas e Títulos preservando 100% dos registros independentes do MER."
    }
}


def load_snapshot() -> Dict[str, List[Dict[str, Any]]]:
    if not SNAPSHOT_PATH.exists():
        raise FileNotFoundError(f"Snapshot não encontrado em {SNAPSHOT_PATH}. Execute inspect_pg.py primeiro.")
    return json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))


def get_mongo_client() -> tuple[MongoClient, str]:
    """Tenta conectar ao MongoDB em nuvem primeiro; se falhar, usa fallback local."""
    cloud_uri = os.getenv("MONGODB_URI", "").strip()
    local_uri = os.getenv("MONGODB_LOCAL_URI", "mongodb://localhost:27017/onepiece").strip()

    candidates = []
    if cloud_uri:
        candidates.append(("cloud", cloud_uri))
    candidates.append(("local", local_uri))

    last_err = None
    for mode, uri in candidates:
        try:
            client = MongoClient(uri, serverSelectionTimeoutMS=4000)
            client.admin.command("ping")
            print(f"[MongoDB] Conectado com sucesso no modo '{mode}' ({uri.split('@')[-1]})")
            return client, mode
        except Exception as exc:
            print(f"[MongoDB] Falha ao conectar no modo '{mode}': {exc}")
            last_err = exc
    raise RuntimeError(f"Não foi possível conectar a nenhuma instância MongoDB: {last_err}")


def transform_data(snap: Dict[str, List[Dict[str, Any]]]) -> Dict[str, List[Dict[str, Any]]]:
    # Índices em memória por PK
    especie_by_id = {r["id_especie"]: r for r in snap["especie"]}
    loc_by_id = {r["id_localizacao"]: r for r in snap["localizacao"]}
    akuma_by_id = {r["id_akuma"]: r for r in snap["akuma_no_mi"]}
    arma_by_id = {r["id_arma"]: r for r in snap["arma"]}
    titulo_by_id = {r["id_titulo"]: r for r in snap["titulo"]}
    sistema_by_id = {r["id_sistema"]: r for r in snap["sistema_combate"]}
    org_by_id = {r["id_organizacao"]: r for r in snap["organizacao"]}
    cargo_by_id = {r["id_cargo"]: r for r in snap["cargo"]}
    navio_by_id = {r["id_navio"]: r for r in snap["navio"]}

    # Subclasses de pessoa
    pirata_by_id = {r["id_pessoa"]: r for r in snap["pirata"]}
    marinheiro_by_id = {r["id_pessoa"]: r for r in snap["marinheiro"]}
    rev_by_id = {r["id_pessoa"]: r for r in snap["revolucionario"]}
    civil_by_id = {r["id_pessoa"]: r for r in snap["civil"]}

    # Subclasses de organização
    bando_by_id = {r["id_organizacao"]: r for r in snap["bando"]}
    marinha_by_id = {r["id_organizacao"]: r for r in snap["marinha"]}
    gov_by_id = {r["id_organizacao"]: r for r in snap["governo_mundial"]}
    exrev_by_id = {r["id_organizacao"]: r for r in snap["exercito_revolucionario"]}

    # Subclasses de poneglyph
    hist_by_id = {r["id_poneglyph"]: r for r in snap["historico"]}
    rota_by_id = {r["id_poneglyph"]: r for r in snap["rota"]}

    # Relações N:N agrupadas por pessoa
    pessoa_akumas = defaultdict(list)
    akuma_usuarios = defaultdict(list)
    for r in snap["pessoa_akumanomi"]:
        pessoa_akumas[r["id_pessoa"]].append(r["id_akuma"])
        akuma_usuarios[r["id_akuma"]].append(r["id_pessoa"])

    pessoa_armas = defaultdict(list)
    for r in snap["pessoa_arma"]:
        pessoa_armas[r["id_pessoa"]].append(r["id_arma"])

    pessoa_titulos = defaultdict(list)
    for r in snap["pessoa_titulo"]:
        pessoa_titulos[r["id_pessoa"]].append(r["id_titulo"])

    pessoa_sistemas = defaultdict(list)
    for r in snap["pessoa_sistema_combate"]:
        pessoa_sistemas[r["id_pessoa"]].append(r["id_sistema"])

    pessoa_cargos = defaultdict(list)
    for r in snap["pessoa_cargo"]:
        pessoa_cargos[r["id_pessoa"]].append(r)

    # 1. PERSONAGENS
    personagens_docs = []
    pessoa_basic_by_id = {}
    for p in snap["pessoa"]:
        pid = p["id_pessoa"]
        esp = especie_by_id.get(p["id_especie"], {})
        loc = loc_by_id.get(p["id_localizacao"], {})

        # Determina tipo_pessoa e detalhes específicos (Polymorphic Pattern)
        tipos_ativos = []
        detalhes_tipo: Dict[str, Any] = {}
        recompensa = 0

        if pid in pirata_by_id:
            tipos_ativos.append("Pirata")
            recompensa = int(pirata_by_id[pid]["recompensa"] or 0)
            detalhes_tipo["pirata"] = {"recompensa": recompensa}
        if pid in marinheiro_by_id:
            tipos_ativos.append("Marinheiro")
            detalhes_tipo["marinheiro"] = {
                "patente": marinheiro_by_id[pid]["patente"],
                "relevancia": marinheiro_by_id[pid]["relevancia"],
            }
        if pid in rev_by_id:
            tipos_ativos.append("Revolucionario")
            detalhes_tipo["revolucionario"] = {
                "atividade": rev_by_id[pid]["atividade"],
                "relevancia": rev_by_id[pid]["relevancia"],
                "batalhao": rev_by_id[pid]["batalhao"],
            }
        if pid in civil_by_id:
            tipos_ativos.append("Civil")
            detalhes_tipo["civil"] = {
                "familia": civil_by_id[pid]["familia"],
                "trabalho": civil_by_id[pid]["trabalho"],
            }

        tipo_principal = tipos_ativos[0] if tipos_ativos else "Civil"

        # Frutas embutidas (ordenadas por id_akuma)
        frutas_list = []
        for aid in sorted(pessoa_akumas[pid]):
            a = akuma_by_id.get(aid)
            if a:
                frutas_list.append({
                    "id_akuma": a["id_akuma"],
                    "nome": a["nome"],
                    "tipo": a["tipo"],
                    "poder": a["poder"],
                    "limitacoes": a["limitacoes"],
                })

        # Títulos embutidos (ordenados por id_titulo DESC para compatibilidade com T1)
        titulos_list = []
        for tid in sorted(pessoa_titulos[pid], reverse=True):
            t = titulo_by_id.get(tid)
            if t:
                titulos_list.append({
                    "id_titulo": t["id_titulo"],
                    "nome": t["nome"],
                    "significado": t["significado"],
                    "origem_titulo": t["origem_titulo"],
                })

        # Armas embutidas
        armas_list = []
        for wid in sorted(pessoa_armas[pid]):
            w = arma_by_id.get(wid)
            if w:
                armas_list.append({
                    "id_arma": w["id_arma"],
                    "nome": w["nome"],
                    "categoria_arma": w["categoria_arma"],
                    "alcance": w["alcance"],
                    "poder_destruicao": w["poder_destruicao"],
                })

        # Sistemas de combate embutidos
        sistemas_list = []
        for sid in sorted(pessoa_sistemas[pid]):
            s = sistema_by_id.get(sid)
            if s:
                sistemas_list.append({
                    "id_sistema": s["id_sistema"],
                    "nome_sistema": s["nome_sistema"],
                    "categoria_combate": s["categoria_combate"],
                })

        # Cargos & Organizações embutidos (ordenados por id_cargo DESC para compatibilidade com vw_onepiecedle_characters)
        cargos_list = []
        for pc in sorted(pessoa_cargos[pid], key=lambda x: x["id_cargo"], reverse=True):
            c = cargo_by_id.get(pc["id_cargo"])
            if c:
                org = org_by_id.get(c["id_organizacao"], {})
                cargos_list.append({
                    "id_cargo": c["id_cargo"],
                    "nome": c["nome"],
                    "nivel_hierarquico": c["nivel_hierarquico"],
                    "responsabilidades": c["responsabilidades"],
                    "data_inicio": pc["data_inicio"],
                    "organizacao_id": c["id_organizacao"],
                    "organizacao_nome": org.get("nome"),
                    "organizacao_tipo": org.get("tipo"),
                })

        # Afiliação principal (mesma lógica da vw_onepiecedle_characters)
        if cargos_list and cargos_list[0].get("organizacao_nome"):
            afiliacao = cargos_list[0]["organizacao_nome"]
            tipo_afiliacao = cargos_list[0]["organizacao_tipo"]
        elif "Marinheiro" in tipos_ativos:
            afiliacao = "Marinha"
            tipo_afiliacao = "Marinha"
        elif "Revolucionario" in tipos_ativos:
            afiliacao = "Exercito Revolucionario"
            tipo_afiliacao = "Exercito Revolucionario"
        elif "Pirata" in tipos_ativos:
            afiliacao = "Pirata Independente"
            tipo_afiliacao = "Bando"
        else:
            afiliacao = "Civil"
            tipo_afiliacao = "Civil"

        doc = {
            "_id": pid,
            "id_pessoa": pid,
            "nome": p["nome"],
            "alcunha": p["alcunha"] or "",
            "genero": p["genero"],
            "status": p["status"],
            "foto_url": photo_for(p["nome"]) or "assets/luffy.png",
            "tipo_pessoa": tipo_principal,
            "tipos": tipos_ativos,
            "recompensa": recompensa,
            "detalhes_tipo": detalhes_tipo,
            "especie": {
                "id_especie": esp.get("id_especie"),
                "nome": esp.get("nome", "Desconhecida"),
                "habilidade": esp.get("habilidade"),
            },
            "origem": {
                "id_localizacao": loc.get("id_localizacao"),
                "terra_natal": loc.get("nome", "Desconhecida"),
                "tipo_local": loc.get("tipo_local"),
                "mar": loc.get("mar", "Desconhecido"),
            },
            "afiliacao_principal": afiliacao,
            "tipo_afiliacao_principal": tipo_afiliacao,
            "akuma_no_mi": frutas_list,
            "titulos": titulos_list,
            "armas": armas_list,
            "sistemas_combate": sistemas_list,
            "cargos": cargos_list,
            "jogavel_onepiecedle": pid not in (8, 9, 14, 15),
        }
        personagens_docs.append(doc)
        pessoa_basic_by_id[pid] = {
            "id_pessoa": pid,
            "nome": p["nome"],
            "alcunha": p["alcunha"] or "",
            "tipo_pessoa": tipo_principal,
        }

    # 2. ORGANIZACOES
    cargos_by_org = defaultdict(list)
    for c in snap["cargo"]:
        cargos_by_org[c["id_organizacao"]].append({
            "id_cargo": c["id_cargo"],
            "nome": c["nome"],
            "nivel_hierarquico": c["nivel_hierarquico"],
            "responsabilidades": c["responsabilidades"],
        })

    trip_by_org = defaultdict(list)
    trip_by_navio = {}
    for tr in snap["tripulacao"]:
        nav = navio_by_id.get(tr["id_navio"], {})
        trip_obj = {
            "id_tripulacao": tr["id_tripulacao"],
            "nome": tr["nome"],
            "qtd_integrantes": tr["qtd_integrantes"],
            "estado_atual": tr["estado_atual"],
            "navio": {
                "id_navio": nav.get("id_navio"),
                "nome": nav.get("nome"),
                "tipo": nav.get("tipo"),
            } if nav else None,
        }
        trip_by_org[tr["id_organizacao"]].append(trip_obj)
        if tr["id_navio"]:
            org = org_by_id.get(tr["id_organizacao"], {})
            trip_by_navio[tr["id_navio"]] = {
                "id_tripulacao": tr["id_tripulacao"],
                "nome_tripulacao": tr["nome"],
                "organizacao_id": tr["id_organizacao"],
                "organizacao_nome": org.get("nome"),
            }

    organizacoes_docs = []
    for o in snap["organizacao"]:
        oid = o["id_organizacao"]
        detalhes = {}
        if oid in bando_by_id:
            detalhes["bando"] = {
                "bandeira": bando_by_id[oid]["bandeira"],
                "qtd_tripulacoes": bando_by_id[oid]["qtd_tripulacoes"],
            }
        if oid in marinha_by_id:
            detalhes["marinha"] = {"importancia": marinha_by_id[oid]["importancia"]}
        if oid in gov_by_id:
            detalhes["governo_mundial"] = {
                "ordem": gov_by_id[oid]["ordem"],
                "inimigos": gov_by_id[oid]["inimigos"],
            }
        if oid in exrev_by_id:
            detalhes["exercito_revolucionario"] = {
                "aliados": exrev_by_id[oid]["aliados"],
                "esquadroes": exrev_by_id[oid]["esquadroes"],
            }

        organizacoes_docs.append({
            "_id": oid,
            "id_organizacao": oid,
            "nome": o["nome"],
            "tipo": o["tipo"],
            "poder": o["poder"],
            "limitacoes": o["limitacoes"],
            "detalhes_tipo": detalhes,
            "cargos": sorted(cargos_by_org[oid], key=lambda x: x["nivel_hierarquico"] or 0),
            "tripulacoes": trip_by_org[oid],
        })

    # 3. AKUMA_NO_MI
    akuma_docs = []
    for a in snap["akuma_no_mi"]:
        aid = a["id_akuma"]
        usuarios = [pessoa_basic_by_id[pid] for pid in akuma_usuarios[aid] if pid in pessoa_basic_by_id]
        akuma_docs.append({
            "_id": aid,
            "id_akuma": aid,
            "nome": a["nome"],
            "tipo": a["tipo"],
            "poder": a["poder"],
            "limitacoes": a["limitacoes"],
            "usuarios": usuarios,
        })

    # 4. NAVIOS
    navios_docs = []
    for n in snap["navio"]:
        nid = n["id_navio"]
        navios_docs.append({
            "_id": nid,
            "id_navio": nid,
            "nome": n["nome"],
            "tipo": n["tipo"],
            "capacidade": n["capacidade"],
            "estado_atual": n["estado_atual"],
            "tripulacao_vinculada": trip_by_navio.get(nid),
        })

    # 5. LOCAIS (Localizacao + Artefato embutido)
    artefatos_by_loc = defaultdict(list)
    for art in snap["artefato"]:
        artefatos_by_loc[art["id_localizacao"]].append({
            "id_artefato": art["id_artefato"],
            "nome": art["nome"],
            "descricao": art["descricao"],
        })

    locais_docs = []
    for l in snap["localizacao"]:
        lid = l["id_localizacao"]
        locais_docs.append({
            "_id": lid,
            "id_localizacao": lid,
            "nome": l["nome"],
            "tipo_local": l["tipo_local"],
            "mar": l["mar"],
            "artefatos": artefatos_by_loc[lid],
        })

    # 6. PONEGLYPHS (Poneglyph + Historico + Rota + Localizacao_Poneglyph)
    locs_by_pon = defaultdict(list)
    for lp in snap["localizacao_poneglyph"]:
        loc = loc_by_id.get(lp["id_localizacao"])
        if loc:
            locs_by_pon[lp["id_poneglyph"]].append({
                "id_localizacao": loc["id_localizacao"],
                "nome": loc["nome"],
                "tipo_local": loc["tipo_local"],
                "mar": loc["mar"],
            })

    poneglyphs_docs = []
    for po in snap["poneglyph"]:
        poid = po["id_poneglyph"]
        detalhes = {}
        subtipo = "Geral"
        if poid in hist_by_id:
            subtipo = "Historico"
            detalhes["historico"] = {
                "evento_historico": hist_by_id[poid]["evento_historico"],
                "descricao": hist_by_id[poid]["descricao"],
            }
        if poid in rota_by_id:
            subtipo = "Rota"
            detalhes["rota"] = {
                "ponto_geografico": rota_by_id[poid]["ponto_geografico"],
                "indicador_rota": rota_by_id[poid]["indicador_rota"],
            }
        poneglyphs_docs.append({
            "_id": poid,
            "id_poneglyph": poid,
            "nome": po["nome"],
            "tipo_conteudo": po["tipo_conteudo"],
            "relevancia_historica": po["relevancia_historica"],
            "subtipo": subtipo,
            "detalhes_tipo": detalhes,
            "localizacoes": locs_by_pon[poid],
        })

    # 7. ARCOS_EVENTOS (Arco + Evento embutido)
    eventos_by_arco = defaultdict(list)
    for ev in snap["evento"]:
        loc = loc_by_id.get(ev["id_localizacao"], {})
        eventos_by_arco[ev["id_arco"]].append({
            "id_evento": ev["id_evento"],
            "nome": ev["nome"],
            "data_evento": ev["data_evento"],
            "categoria_evento": ev["categoria_evento"],
            "impacto": ev["impacto"],
            "localizacao": {
                "id_localizacao": loc.get("id_localizacao"),
                "nome": loc.get("nome"),
                "mar": loc.get("mar"),
            } if loc else None,
        })

    arcos_docs = []
    for ar in snap["arco"]:
        arid = ar["id_arco"]
        arcos_docs.append({
            "_id": arid,
            "id_arco": arid,
            "nome": ar["nome"],
            "capitulo_inicio": ar["capitulo_inicio"],
            "capitulo_fim": ar["capitulo_fim"],
            "narrativa_principal": ar["narrativa_principal"],
            "eventos": eventos_by_arco[arid],
        })

    # 8. SISTEMAS_COMBATE (Sistema_Combate + Tecnica embutida)
    tecnicas_by_sis = defaultdict(list)
    for tec in snap["tecnica"]:
        tecnicas_by_sis[tec["id_sistema"]].append({
            "id_tecnica": tec["id_tecnica"],
            "nome": tec["nome"],
            "descricao": tec["descricao"],
        })

    sistemas_docs = []
    for sc in snap["sistema_combate"]:
        sid = sc["id_sistema"]
        sistemas_docs.append({
            "_id": sid,
            "id_sistema": sid,
            "nome_sistema": sc["nome_sistema"],
            "categoria_combate": sc["categoria_combate"],
            "descricao": sc["descricao"],
            "tecnicas": tecnicas_by_sis[sid],
        })

    # 9. CATALOGOS_DOMINIO (Especie, Arma, Titulo)
    catalogos_docs = []
    for e in snap["especie"]:
        catalogos_docs.append({
            "_id": f"especie_{e['id_especie']}",
            "categoria": "especie",
            "id_origem": e["id_especie"],
            "nome": e["nome"],
            "descricao": e["descricao"],
            "habilidade": e["habilidade"],
        })
    for w in snap["arma"]:
        catalogos_docs.append({
            "_id": f"arma_{w['id_arma']}",
            "categoria": "arma",
            "id_origem": w["id_arma"],
            "nome": w["nome"],
            "categoria_arma": w["categoria_arma"],
            "alcance": w["alcance"],
            "poder_destruicao": w["poder_destruicao"],
        })
    for t in snap["titulo"]:
        catalogos_docs.append({
            "_id": f"titulo_{t['id_titulo']}",
            "categoria": "titulo",
            "id_origem": t["id_titulo"],
            "nome": t["nome"],
            "significado": t["significado"],
            "origem_titulo": t["origem_titulo"],
        })

    return {
        "personagens": personagens_docs,
        "organizacoes": organizacoes_docs,
        "akuma_no_mi": akuma_docs,
        "navios": navios_docs,
        "locais": locais_docs,
        "poneglyphs": poneglyphs_docs,
        "arcos_eventos": arcos_docs,
        "sistemas_combate": sistemas_docs,
        "catalogos_dominio": catalogos_docs,
    }


def apply_validators_and_indexes(db):
    # JSON Schema validator na coleção principal personagens
    db.command("collMod", "personagens", validator={
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["id_pessoa", "nome", "tipo_pessoa", "recompensa"],
            "properties": {
                "id_pessoa": {"bsonType": "int"},
                "nome": {"bsonType": "string"},
                "tipo_pessoa": {"enum": ["Pirata", "Marinheiro", "Revolucionario", "Civil"]},
                "recompensa": {"bsonType": ["int", "long"]},
            },
        }
    })

    # Índices otimizados
    db.personagens.create_index([("nome", TEXT), ("alcunha", TEXT), ("afiliacao_principal", TEXT)], name="idx_personagens_text")
    db.personagens.create_index([("titulos.nome", ASCENDING), ("recompensa", DESCENDING)], name="idx_busca1_shichibukai")
    db.personagens.create_index([("tipos", ASCENDING), ("detalhes_tipo.marinheiro.patente", ASCENDING)], name="idx_busca2_marinheiros")
    db.personagens.create_index([("cargos.organizacao_id", ASCENDING), ("cargos.nome", ASCENDING)], name="idx_busca3_bandos")
    db.personagens.create_index([("jogavel_onepiecedle", ASCENDING)], name="idx_onepiecedle")

    db.akuma_no_mi.create_index([("nome", TEXT), ("poder", TEXT)], name="idx_akuma_text")
    db.akuma_no_mi.create_index([("tipo", ASCENDING)], name="idx_akuma_tipo")
    db.organizacoes.create_index([("tipo", ASCENDING), ("nome", ASCENDING)], name="idx_org_tipo_nome")
    db.locais.create_index([("mar", ASCENDING)], name="idx_locais_mar")
    db.catalogos_dominio.create_index([("categoria", ASCENDING), ("nome", ASCENDING)], name="idx_catalogos_cat")


def validate_queries_against_postgres(db) -> Dict[str, Any]:
    """Executa Busca 1, 2 e 3 no MongoDB e compara com os resultados originais do PostgreSQL."""
    # Busca 1 em MongoDB
    b1_mongo = list(db.personagens.aggregate([
        {"$match": {"tipos": "Pirata", "titulos.nome": "Shichibukai"}},
        {"$project": {"_id": 0, "personagem": "$nome", "alcunha": 1, "recompensa": "$detalhes_tipo.pirata.recompensa"}},
        {"$sort": {"recompensa": -1}},
    ]))

    # Busca 2 em MongoDB
    b2_mongo = list(db.personagens.aggregate([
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

    # Busca 3 em MongoDB
    b3_mongo = list(db.personagens.aggregate([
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

    # Comparação com PostgreSQL ao vivo (se acessível)
    pg_comparison = {"checked": False}
    try:
        if not DEFAULT_PG_URL:
            raise RuntimeError("PG_DATABASE_URL não definida: auditoria de paridade pulada")
        conn = psycopg2.connect(DEFAULT_PG_URL, connect_timeout=5)
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

        cur.execute("""
            SELECT p.nome AS personagem, p.alcunha, pi.recompensa
            FROM Pessoa p
            JOIN Pirata pi ON pi.id_pessoa = p.id_pessoa
            JOIN Pessoa_Titulo pt ON pt.id_pessoa = p.id_pessoa
            JOIN Titulo t ON t.id_titulo = pt.id_titulo
            WHERE t.nome = 'Shichibukai'
            ORDER BY pi.recompensa DESC;
        """)
        b1_pg = [dict(r) for r in cur.fetchall()]

        cur.execute("""
            SELECT m.patente, p.nome AS personagem, p.alcunha, e.nome AS especie, a.nome AS fruta, a.tipo AS tipo_fruta
            FROM Marinheiro m
            JOIN Pessoa p ON p.id_pessoa = m.id_pessoa
            JOIN Especie e ON e.id_especie = p.id_especie
            JOIN Pessoa_AkumaNoMi pa ON pa.id_pessoa = p.id_pessoa
            JOIN Akuma_no_Mi a ON a.id_akuma = pa.id_akuma
            ORDER BY m.patente, p.nome;
        """)
        b2_pg = [dict(r) for r in cur.fetchall()]

        cur.execute("""
            WITH soma_bando AS (
                SELECT c.id_organizacao, SUM(pi.recompensa) AS soma_recompensas
                FROM Bando b
                JOIN Cargo c ON c.id_organizacao = b.id_organizacao
                JOIN Pessoa_Cargo pc ON pc.id_cargo = c.id_cargo
                JOIN Pirata pi ON pi.id_pessoa = pc.id_pessoa
                GROUP BY c.id_organizacao
                HAVING SUM(pi.recompensa) > 1000000
            )
            SELECT cap.nome AS capitao, cap.alcunha, pcap.recompensa AS recompensa_capitao, org.nome AS bando, sb.soma_recompensas::bigint AS soma_recompensas
            FROM soma_bando sb
            JOIN Organizacao org ON org.id_organizacao = sb.id_organizacao
            JOIN Cargo cc ON cc.id_organizacao = org.id_organizacao AND cc.nome = 'Capitao'
            JOIN Pessoa_Cargo pcc ON pcc.id_cargo = cc.id_cargo
            JOIN Pessoa cap ON cap.id_pessoa = pcc.id_pessoa
            JOIN Pirata pcap ON pcap.id_pessoa = cap.id_pessoa
            ORDER BY sb.soma_recompensas DESC;
        """)
        b3_pg = [dict(r) for r in cur.fetchall()]

        cur.close()
        conn.close()

        pg_comparison = {
            "checked": True,
            "busca1_match": b1_mongo == b1_pg,
            "busca1_counts": {"mongo": len(b1_mongo), "pg": len(b1_pg)},
            "busca2_match": b2_mongo == b2_pg,
            "busca2_counts": {"mongo": len(b2_mongo), "pg": len(b2_pg)},
            "busca3_match": b3_mongo == b3_pg,
            "busca3_counts": {"mongo": len(b3_mongo), "pg": len(b3_pg)},
        }
    except Exception as exc:
        pg_comparison = {"checked": False, "error": str(exc)}

    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "busca1": b1_mongo,
        "busca2": b2_mongo,
        "busca3": b3_mongo,
        "pg_comparison": pg_comparison,
    }


def main():
    snap = load_snapshot()
    collections = transform_data(snap)

    client, mode = get_mongo_client()
    db_name = os.getenv("MONGODB_DB_NAME", "onepiece")
    db = client[db_name]

    print(f"\n[ETL] Populando banco '{db_name}' com {len(collections)} coleções...")
    samples = {}
    for col_name, docs in collections.items():
        db[col_name].drop()
        if docs:
            db[col_name].insert_many(docs)
            samples[col_name] = {
                "total_documentos": len(docs),
                "origem_sql": MIGRATION_MAP[col_name]["origem_sql"],
                "estrategia": MIGRATION_MAP[col_name]["estrategia"],
                "documento_exemplo": docs[0],
            }
        print(f"  ✓ {col_name:<20} -> {len(docs):>3} documentos")

    # Salvar metadados da migração dentro do próprio banco para consulta dinâmica pela UI
    db["_migration_metadata"].drop()
    db["_migration_metadata"].insert_one({
        "_id": "t1_to_t2_summary",
        "migrated_at": datetime.now(timezone.utc).isoformat(),
        "source_engine": "PostgreSQL 16 (Neon DB)",
        "target_engine": "MongoDB 7",
        "source_tables_count": 32,
        "source_views_count": 1,
        "target_collections_count": len(collections),
        "collections_map": MIGRATION_MAP,
    })

    apply_validators_and_indexes(db)
    print("[ETL] Validadores $jsonSchema e índices criados com sucesso.")

    validation = validate_queries_against_postgres(db)
    # Grava o resultado da auditoria no banco para a UI (Missões) exibir o selo de paridade
    # (só grava quando a comparação com o PostgreSQL realmente rodou; sem PG, a UI usa o último resultado auditado)
    if validation.get("pg_comparison", {}).get("checked"):
        db["_migration_metadata"].update_one(
            {"_id": "t1_to_t2_summary"},
            {"$set": {"validation": validation["pg_comparison"]}},
        )
    SAMPLES_PATH.write_text(json.dumps(samples, indent=2, ensure_ascii=False), encoding="utf-8")
    VALIDATION_PATH.write_text(json.dumps(validation, indent=2, ensure_ascii=False), encoding="utf-8")

    cmp = validation["pg_comparison"]
    print("\n=== VALIDAÇÃO POSTGRESQL vs MONGODB ===")
    if cmp.get("checked"):
        print(f"  Busca 1 (Shichibukai): {'OK (100% IGUAL)' if cmp['busca1_match'] else 'DIFERENTE'} {cmp['busca1_counts']}")
        print(f"  Busca 2 (Marinha+Fruta): {'OK (100% IGUAL)' if cmp['busca2_match'] else 'DIFERENTE'} {cmp['busca2_counts']}")
        print(f"  Busca 3 (Bandos > 1M): {'OK (100% IGUAL)' if cmp['busca3_match'] else 'DIFERENTE'} {cmp['busca3_counts']}")
    else:
        print(f"  Comparação ao vivo indisponível: {cmp.get('error')}")

    client.close()


if __name__ == "__main__":
    main()
