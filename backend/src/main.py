from datetime import datetime, timezone
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from src.database import get_connection_info
from src.routers import encyclopedia, missions, onepiecedle, query, schema, stats

app = FastAPI(
    title="One Piece Grand Line NoSQL API",
    version="3.0.0",
    description="Backend REST em Python/FastAPI integrado ao MongoDB (Cloud-First + Local Fallback) para Banco de Dados II (UNESP).",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Rotas da API NoSQL
app.include_router(stats.router, prefix="/api")
app.include_router(query.router, prefix="/api")
app.include_router(schema.router, prefix="/api")
app.include_router(encyclopedia.router, prefix="/api")
app.include_router(onepiecedle.router, prefix="/api")
app.include_router(missions.router, prefix="/api")


@app.get("/api/health", tags=["Health"])
def health_check():
    conn = get_connection_info()
    return {
        "status": "ok" if conn.get("mode") != "error" else "degraded",
        "backend": "FastAPI + PyMongo",
        "database": conn,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


FRONTEND_DIR = Path(__file__).resolve().parent.parent.parent / "frontend"
if FRONTEND_DIR.is_dir():
    _INDEX_HTML = (FRONTEND_DIR / "index.html").read_text(encoding="utf-8")

    @app.get("/", include_in_schema=False, response_class=HTMLResponse)
    @app.get("/index.html", include_in_schema=False, response_class=HTMLResponse)
    def index(request: Request):
        """Serve a SPA preenchendo a URL pública (necessária para a prévia do link / og:image)."""
        proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
        host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
        return HTMLResponse(_INDEX_HTML.replace("__BASE_URL__", f"{proto}://{host}"))

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
else:
    @app.get("/", include_in_schema=False)
    def root():
        return {
            "message": "One Piece Grand Line NoSQL API (FastAPI + MongoDB)",
            "docs": "/docs",
            "health": "/api/health",
        }
