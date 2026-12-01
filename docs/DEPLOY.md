# Deploy: MongoDB Atlas + Render.io

Arquitetura em produção: **1 Web Service no Render** (FastAPI serve a API em `/api/*`, a doc em `/docs` e o frontend em `/`) conectado a **1 cluster gratuito no MongoDB Atlas**.

## Custo: R$ 0

| Serviço | Plano | Limite relevante |
| :--- | :--- | :--- |
| MongoDB Atlas | **M0 Free** (gratuito para sempre) | 512 MB de armazenamento (o banco usa < 1 MB), 1 cluster M0 por projeto |
| Render | **Free Web Service** | 750 h/mês de instância (suficiente para 1 serviço 24/7); hiberna após ~15 min sem acesso |

Não escolha nenhum plano pago (Atlas **M10+/Flex** ou Render **Starter**) e confira cada tela de cadastro.

---

## Parte 1 · Banco no MongoDB Atlas

### 1.1 Criar o cluster
1. Acesse https://cloud.mongodb.com e crie uma conta (ou entre).
2. **Create** → **M0 (Free)** → provedor AWS, região próxima (ex.: `São Paulo (sa-east-1)`) → nome `grandline` → **Create Deployment**.

### 1.2 Usuário do banco
1. **Security → Database Access → Add New Database User**.
2. Método *Password*, usuário `grandline_app`, gere uma senha forte **sem caracteres especiais** (evita ter que codificar a URI).
3. Privilégio: **Read and write to any database** → **Add User**.

### 1.3 Liberar acesso de rede
O plano gratuito do Render não tem IP fixo, então:
**Security → Network Access → Add IP Address → Allow Access from Anywhere (`0.0.0.0/0`)** → Confirm.

### 1.4 Copiar a connection string
**Database → Connect → Drivers → Python**. Copie e ajuste:
```
mongodb+srv://grandline_app:<SENHA>@grandline.xxxxx.mongodb.net/onepiece?retryWrites=true&w=majority&appName=grandline
```

### 1.5 Carregar os dados (escolha UMA opção)

**Opção A (recomendada): copiar o banco local já validado** (coleções, índices e `$jsonSchema` idênticos). Com o `docker compose up` rodando:
```bash
export MONGODB_URI='mongodb+srv://grandline_app:<SENHA>@grandline.xxxxx.mongodb.net/onepiece?retryWrites=true&w=majority'

# 1) exporta o banco local
docker exec onepiece_mongo mongodump --db onepiece --archive --gzip > onepiece.archive.gz

# 2) restaura no Atlas (usa as ferramentas da imagem mongo:7, nada para instalar)
docker run --rm -v "$PWD":/w mongo:7 \
  mongorestore --uri "$MONGODB_URI" --gzip --archive=/w/onepiece.archive.gz --drop --nsInclude 'onepiece.*'
```

**Opção B: rodar o ETL a partir do snapshot do PostgreSQL**
```bash
pip install pymongo dnspython psycopg2-binary
export MONGODB_URI='mongodb+srv://...'
python migration/migrate_pg_to_mongo.py
```
(Se o PostgreSQL/Neon não estiver acessível, a carga funciona a partir de `migration/pg_snapshot.json`; só a auditoria de paridade é pulada e a interface usa o último resultado auditado.)

### 1.6 Conferir
No Atlas: **Database → Browse Collections** → banco `onepiece` com 9 coleções (+ `_migration_metadata`), 265 documentos, `personagens` com 6 índices.

---

## Parte 2 · Aplicação no Render

### 2.1 Código no GitHub
A versão nova já está no `main` (Pull Request #1). Basta atualizar a cópia local:
```bash
git checkout main && git pull origin main
```
> **Backup:** a versão anterior ao redesign está no branch `backup/pre-refactor` (tag `v-pre-refactor`). Para publicá-la numa emergência: no Render, **Settings → Branch** = `backup/pre-refactor` → **Manual Deploy**. Para só consultar: `git checkout v-pre-refactor`.

### 2.2 Criar o serviço (Blueprint, usa o `render.yaml`)
1. https://dashboard.render.com → **New → Blueprint**.
2. Conecte o repositório do GitHub e selecione o branch `main`.
3. O Render lê o `render.yaml` e cria o serviço `onepiece-dashboard-nosql`:
   - Build: `pip install -r backend/requirements.txt`
   - Start: `PYTHONPATH=backend uvicorn src.main:app --host 0.0.0.0 --port $PORT`
   - Health check: `/api/health`
4. Ele vai pedir o valor de **`MONGODB_URI`** (marcado `sync: false`): cole a connection string do Atlas.
5. **Apply**. O primeiro deploy leva ~3–5 minutos.

> Alternativa sem Blueprint: **New → Web Service**, mesmo repositório, Runtime *Python 3*, e preencha Build/Start/Health check acima e as variáveis `MONGODB_URI`, `MONGODB_DB_NAME=onepiece`, `PYTHON_VERSION=3.11.9`.

### 2.3 Verificar
- `https://<seu-servico>.onrender.com/api/health` → `"mode": "cloud"` (se aparecer `local-*` ou `error`, a `MONGODB_URI` está errada ou o IP não foi liberado no Atlas).
- `https://<seu-servico>.onrender.com/` → o Den Den Mushi no topo deve aparecer **verde, "Atlas (nuvem)"**.
- `https://<seu-servico>.onrender.com/docs` → Swagger da API.
- Botão 🧭 **Tour guiado** percorre o app inteiro; `Ctrl+K` abre a busca global.
- Abra `#/missoes/busca3` e confira o selo **PARIDADE 100%**.

### 2.4 Observações do plano gratuito
- As bibliotecas de interface (Fuse.js, canvas-confetti, driver.js, Chart.js) vêm do CDN público jsDelivr: gratuitas, sem instalação nem chave.
- O serviço **hiberna após ~15 min sem acesso**; a primeira visita depois disso demora ~30–60 s. Abra o link alguns minutos antes de apresentar.
- Cada `git push` no `main` dispara um novo deploy automaticamente.

---

## Parte 3 · Fotos dos personagens
1. (Opcional) `python migration/fetch_photos.py` baixa os retratos da One Piece Wiki para `frontend/assets/characters/`, ou coloque as imagens manualmente lá com o nome do personagem (`nico_robin.jpg`, `gol_d_roger.png`...).
2. `MONGODB_URI='mongodb+srv://...' python migration/photos.py` atualiza o campo `foto_url` no Atlas (sem a variável, atualiza o Mongo local).
3. `git add frontend/assets/characters && git commit && git push` para o Render publicar as imagens.

---

## Problemas comuns
| Sintoma | Causa provável |
| :--- | :--- |
| `/api/health` mostra `error` / timeout | IP não liberado no Atlas (passo 1.3) ou senha errada na URI |
| `bad auth : authentication failed` | usuário/senha da URI; caracteres especiais na senha precisam de URL-encode |
| Página carrega sem dados | banco vazio: refaça o passo 1.5 e confira o nome `onepiece` |
| Build falha no Render | confira `PYTHON_VERSION=3.11.9` e o caminho `backend/requirements.txt` |
