import os


class Settings:
    """Configurações do backend com suporte Cloud-First (Render/Atlas) + Fallback Local."""

    # URI do banco MongoDB em nuvem (MongoDB Atlas / Render env var)
    MONGODB_URI: str = os.getenv("MONGODB_URI", "").strip()

    # URI de fallback local (Docker service 'mongo' ou localhost)
    MONGODB_LOCAL_URI: str = os.getenv(
        "MONGODB_LOCAL_URI", "mongodb://localhost:27017/onepiece"
    ).strip()

    MONGODB_DB_NAME: str = os.getenv("MONGODB_DB_NAME", "onepiece").strip()
    PORT: int = int(os.getenv("PORT", "3001"))


settings = Settings()
