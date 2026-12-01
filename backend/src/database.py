import logging
import threading
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from bson import ObjectId
from pymongo import MongoClient
from pymongo.database import Database

from src.config import settings

logger = logging.getLogger("onepiece.database")

_lock = threading.Lock()
_client: Optional[MongoClient] = None
_connection_info: Dict[str, Any] = {
    "mode": "disconnected",
    "label": "Desconectado",
    "database": settings.MONGODB_DB_NAME,
    "fallback_used": False,
    "fallback_reason": None,
}


def _mask_uri(uri: str) -> str:
    try:
        parsed = urlparse(uri)
        host = parsed.hostname or "unknown"
        port = f":{parsed.port}" if parsed.port else ""
        return f"{parsed.scheme}://{host}{port}"
    except Exception:
        return "mongodb://***"


def _build_candidates() -> List[Tuple[str, str, str]]:
    """Ordem de prioridade: 1) Cloud deployado (MONGODB_URI), 2) Local configurado (Docker), 3) Localhost."""
    candidates: List[Tuple[str, str, str]] = []
    if settings.MONGODB_URI:
        candidates.append(("cloud", "MongoDB Cloud (Atlas)", settings.MONGODB_URI))
    if settings.MONGODB_LOCAL_URI:
        is_docker = "://mongo:" in settings.MONGODB_LOCAL_URI or "://mongo/" in settings.MONGODB_LOCAL_URI
        mode = "local-docker" if is_docker else "local-host"
        label = "MongoDB Local (Docker Fallback)" if is_docker else "MongoDB Local (Host Fallback)"
        candidates.append((mode, label, settings.MONGODB_LOCAL_URI))

    default_host = "mongodb://localhost:27017/onepiece"
    if all(uri != default_host for _, _, uri in candidates):
        candidates.append(("local-host", "MongoDB Local (localhost:27017)", default_host))

    return candidates


def _connect() -> MongoClient:
    global _client, _connection_info

    candidates = _build_candidates()
    cloud_error: Optional[str] = None
    last_error: Optional[Exception] = None

    for mode, label, uri in candidates:
        try:
            timeout_ms = 4500 if mode == "cloud" else 2500
            client = MongoClient(
                uri,
                serverSelectionTimeoutMS=timeout_ms,
                connectTimeoutMS=timeout_ms,
                socketTimeoutMS=15000,
                maxPoolSize=20,
            )
            client.admin.command("ping")
            _client = client
            _connection_info = {
                "mode": mode,
                "label": label,
                "endpoint": _mask_uri(uri),
                "database": settings.MONGODB_DB_NAME,
                "fallback_used": mode != "cloud",
                "fallback_reason": cloud_error if mode != "cloud" else None,
            }
            logger.info("Conectado ao MongoDB [%s] em %s", mode, _mask_uri(uri))
            return client
        except Exception as exc:
            logger.warning("Falha ao conectar no MongoDB [%s]: %s", mode, exc)
            if mode == "cloud":
                cloud_error = str(exc)
            last_error = exc

    raise RuntimeError(f"Nenhuma instância MongoDB acessível (Cloud ou Local). Último erro: {last_error}")


def get_client() -> MongoClient:
    global _client
    if _client is not None:
        return _client
    with _lock:
        if _client is None:
            return _connect()
        return _client


def get_db() -> Database:
    return get_client()[settings.MONGODB_DB_NAME]


def get_connection_info() -> Dict[str, Any]:
    if _client is None:
        try:
            get_client()
        except Exception as exc:
            return {
                "mode": "error",
                "label": "Erro de Conexão",
                "database": settings.MONGODB_DB_NAME,
                "fallback_used": False,
                "fallback_reason": str(exc),
            }
    return dict(_connection_info)


def serialize_bson(obj: Any) -> Any:
    """Converte recursivamente tipos BSON (ObjectId, datetime) para formatos serializáveis em JSON."""
    if isinstance(obj, ObjectId):
        return str(obj)
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, list):
        return [serialize_bson(item) for item in obj]
    if isinstance(obj, dict):
        return {k: serialize_bson(v) for k, v in obj.items()}
    return obj
