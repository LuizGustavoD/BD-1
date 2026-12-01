from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class MongoQueryRequest(BaseModel):
    collection: str = Field(..., description="Nome da coleção MongoDB")
    operation: str = Field("find", description="find | aggregate | insertOne | updateOne | deleteOne")
    filter: Optional[Dict[str, Any]] = Field(default_factory=dict)
    projection: Optional[Dict[str, Any]] = None
    sort: Optional[Dict[str, int]] = None
    limit: Optional[int] = 100
    pipeline: Optional[List[Dict[str, Any]]] = None
    document: Optional[Dict[str, Any]] = None
    update: Optional[Dict[str, Any]] = None


class MongoQueryResponse(BaseModel):
    success: bool
    operation: str = "find"
    collection: str = ""
    columns: List[str] = Field(default_factory=list)
    rows: List[Dict[str, Any]] = Field(default_factory=list)
    rawDocuments: List[Dict[str, Any]] = Field(default_factory=list)
    rowCount: int = 0
    executionTimeMs: int = 0
    message: Optional[str] = None
    error: Optional[str] = None


class KPIs(BaseModel):
    totalPessoas: int
    totalAkuma: int
    totalColecoes: int
    totalDocumentos: int
    maxBandoBounty: Any
    maxBandoNome: str
    tabelasMigradas: int = 32


class StatsResponse(BaseModel):
    success: bool
    connection: Dict[str, Any]
    busca1: List[Dict[str, Any]]
    busca2: List[Dict[str, Any]]
    busca3: List[Dict[str, Any]]
    akumaDist: List[Dict[str, Any]]
    marineDist: List[Dict[str, Any]]
    factionDist: List[Dict[str, Any]] = Field(default_factory=list)
    seaDist: List[Dict[str, Any]] = Field(default_factory=list)
    kpis: KPIs
    featuredCaptain: Optional[Dict[str, Any]] = None
    featuredCaptains: List[Dict[str, Any]] = Field(default_factory=list)


class CharacterCreateRequest(BaseModel):
    nome: str
    alcunha: str = ""
    genero: str = "Masculino"
    status: str = "Vivo"
    tipo_pessoa: str = "Pirata"
    recompensa: int = 0
    patente: Optional[str] = None
    especie_nome: str = "Humano"
    terra_natal: str = "East Blue"
    mar: str = "East Blue"
    afiliacao_principal: str = "Pirata Independente"
    cargo_nome: Optional[str] = None
    fruta_nome: Optional[str] = None
    fruta_tipo: Optional[str] = None
    fruta_poder: Optional[str] = None
    titulos: List[str] = Field(default_factory=list)
    sistemas_combate: List[str] = Field(default_factory=list)
    armas: List[str] = Field(default_factory=list)
    foto_url: str = "assets/luffy.png"


class FruitCreateRequest(BaseModel):
    nome: str
    tipo: str = "Paramecia"
    poder: str
    limitacoes: str = "Perda da capacidade de nadar e fraqueza a Kairoseki"
