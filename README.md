<div align="center">

<img src="bio-api-hub/frontend/public/bio-icon.svg" width="72" alt="BioNexus logo" />

# BioNexus

### Biomedical Knowledge Graph API & Explorer

**One identifier in. Every database out.** BioNexus is a smart API integration hub that resolves biological identifiers across UniProt, NCBI Gene, Ensembl, ChEMBL, PubChem and more — federated through [BioThings Explorer](https://biothings.io/) — with confidence scoring, data-quality pipelines, and real-time updates.

<p>
<img alt="React" src="https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white" />
<img alt="Node.js" src="https://img.shields.io/badge/Node.js-16%2B-339933?logo=nodedotjs&logoColor=white" />
<img alt="Express" src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" />
<img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-15-4169E1?logo=postgresql&logoColor=white" />
<img alt="Redis" src="https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white" />
<img alt="Docker" src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" />
<img alt="Vite" src="https://img.shields.io/badge/Vite-4-646CFF?logo=vite&logoColor=white" />
</p>

</div>

---

## The problem

Biomedical data is fragmented across dozens of specialized databases, each with its own identifier scheme. A single gene might be `P04637` in UniProt, `7157` in NCBI Gene, `ENSG00000141510` in Ensembl, and `HGNC:11998` in HGNC. Researchers and pipelines waste enormous effort translating between these namespaces — and there is no single, trustworthy answer when sources disagree.

**BioNexus solves this** by treating cross-database resolution as a first-class service:

- **Resolve** any identifier to its equivalents in other databases via the BioThings Explorer knowledge graph, with direct-API connectors as fallback.
- **Score** every mapping with a confidence value and full provenance (which path produced it).
- **Validate** results against configurable data-quality rules and flag conflicts when sources disagree.
- **Scale** from a single lookup to batched jobs of thousands, with live progress streamed over WebSockets.
- **Cache** aggressively (Redis + in-memory) so repeated queries never re-hit external APIs.

---

## Architecture

BioNexus is a containerized full-stack system. A React SPA talks to a stateless Express API, which orchestrates the BioThings Explorer query engine, direct database connectors, a PostgreSQL store of resolved mappings, a Redis cache, and a Bull job queue for batch work. Long-running operations push progress back to the client over Socket.IO.

```mermaid
flowchart TB
    subgraph Client["🖥️  Frontend — React 18 + Vite"]
        UI["Dashboard · Mapping · Batch · Validation · Pipeline · Status"]
        RQ["React Query cache"]
        WS_C["Socket.IO client"]
    end

    subgraph API["⚙️  Backend — Node.js + Express"]
        REST["REST API  /api/v1/*"]
        AUTH["JWT auth + rate limiting"]
        MAP["Mapping service"]
        VAL["Validation service"]
        PIPE["Pipeline service"]
        WS_S["Socket.IO server"]
        QUEUE["Bull queue (batch jobs)"]
    end

    subgraph Data["🗄️  State"]
        PG[("PostgreSQL<br/>mappings · runs · rules")]
        REDIS[("Redis<br/>cache + queue")]
    end

    subgraph External["🌐  Biomedical sources"]
        BTE["BioThings Explorer<br/>(knowledge graph)"]
        CONN["Direct connectors<br/>UniProt · NCBI · ChEMBL · PubChem"]
    end

    UI --> RQ --> REST
    WS_C <-.realtime.-> WS_S
    REST --> AUTH --> MAP & VAL & PIPE
    MAP --> BTE
    MAP --> CONN
    MAP --> REDIS
    MAP --> PG
    PIPE --> QUEUE --> REDIS
    QUEUE -.progress.-> WS_S
    VAL --> PG
```

### How a mapping is resolved

1. Request hits `POST /api/v1/mapping/map` (`P04637`, UniProt → NCBI Gene).
2. The mapping service checks the **Redis / in-memory cache**; on a hit it returns immediately.
3. On a miss it queries **BioThings Explorer**, falling back to **direct connectors** per the request priority.
4. Each candidate is **confidence-scored** and annotated with provenance.
5. Results are **persisted to PostgreSQL** and cached, then returned with a `cached` flag.
6. For batch jobs, work is enqueued in **Bull** and `batch:progress` events stream to the client.

---

## Tech stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite, React Router, TanStack Query, Tailwind CSS, Recharts, Framer Motion, Socket.IO client, Zustand |
| **Backend** | Node.js, Express, Socket.IO, BioThings Explorer query engine, Bull, JWT, Helmet, express-rate-limit, Joi/express-validator, Winston |
| **Data** | PostgreSQL 15 (Knex migrations), Redis 7 (cache + queue) |
| **Infra** | Docker & Docker Compose, Nginx (frontend prod image), pgAdmin, Bull Board |

---

## Key features

- 🔗 **Cross-database identifier mapping** through BioThings Explorer with direct-connector fallback.
- 📊 **Analytics dashboard** — totals, source/target distributions, confidence tiers, resolution-source breakdown.
- 🧪 **Confidence & provenance** on every mapping, with cached-result detection.
- 📦 **Batch processing** with chunking and live per-job progress (Bull + WebSockets).
- ✅ **Validation pipelines** with configurable rules and conflict resolution.
- 🗺️ **Database status monitor** — live health, latency, and coverage per source.
- ⚡ **Multi-level caching** (Redis + node-cache) to minimize external API calls.
- 🔐 **Production hardening** — JWT auth, per-IP rate limiting, Helmet headers, input validation.
- 🎭 **Demo mode** — the frontend runs fully standalone on realistic mock data (no backend required).

---

## Screenshots

> The frontend ships with a **demo mode** (mocked data) so the full UI can be explored without a backend. Capture these from `npm run dev:demo`.

| Dashboard | Identifier Mapping | Database Status |
| --- | --- | --- |
| _`docs/screenshot-dashboard.png`_ | _`docs/screenshot-mapping.png`_ | _`docs/screenshot-status.png`_ |

<!-- Replace the placeholders above with real screenshots, e.g.:
![Dashboard](docs/screenshot-dashboard.png)
-->

---

## Running locally

### Full stack (Docker Compose)

Requires Docker & Docker Compose. From `bio-api-hub/`:

```bash
cd bio-api-hub
docker-compose up -d
```

This starts the full environment:

| Service | URL | Notes |
| --- | --- | --- |
| Frontend | http://localhost:5173 | React app |
| Backend API | http://localhost:3000 | Express + Socket.IO |
| API health | http://localhost:3000/health | liveness probe |
| Bull Board | http://localhost:3001 | queue monitoring |
| pgAdmin | http://localhost:5050 | database admin |
| PostgreSQL | localhost:5432 | `bioapi` / `bioapi123` (dev only) |
| Redis | localhost:6379 | cache + queue |

Then run migrations:

```bash
docker-compose exec backend npm run migrate
```

### Manual (without Docker)

```bash
# Backend — needs PostgreSQL + Redis running locally
cd bio-api-hub/backend
npm install
cp env.example .env        # then edit values
npm run migrate
npm run dev                # http://localhost:3000

# Frontend
cd bio-api-hub/frontend
npm install
npm run dev                # http://localhost:5173
```

### Frontend demo mode (no backend)

The frontend can run entirely on mocked data — useful for design work, screenshots, or a static deploy (e.g. GitHub Pages):

```bash
cd bio-api-hub/frontend
npm install
npm run dev:demo           # dev server with mocked API
# or a static build:
npm run build:demo         # outputs to dist/
```

Demo mode is toggled by `VITE_DEMO_MODE=true` (set in `.env.demo`). In this mode the API layer resolves in-memory fixtures instead of calling the backend, and the WebSocket layer reports a healthy "Live Demo" state.

---

## Project structure

```
BioNexus/
├── README.md                     # you are here
└── bio-api-hub/
    ├── docker-compose.yml        # full dev environment
    ├── docker-compose.prod.yml   # production topology
    ├── backend/                  # Node.js + Express API
    │   ├── src/
    │   │   ├── routes/           # /mapping /validation /pipeline /database /auth
    │   │   ├── services/         # mapping, validation, pipeline, cache, BioThings
    │   │   │   └── database.connectors/   # UniProt, NCBI, ChEMBL, PubChem
    │   │   ├── middleware/       # auth, rate limiting, error handling
    │   │   ├── models/           # data-access layer
    │   │   └── utils/            # db, logger, socket
    │   └── migrations/           # Knex schema migrations
    └── frontend/                 # React + Vite SPA
        └── src/
            ├── pages/            # Dashboard, Mapping, Batch, Validation, Pipeline, Status
            ├── components/       # Layout, SearchInterface, MappingResults, UI primitives
            ├── services/         # API client + demo fixtures
            └── hooks/            # WebSocket state
```

---

## API overview

All endpoints are versioned under `/api/v1`.

```http
POST /api/v1/mapping/map           # resolve a single identifier
POST /api/v1/mapping/batch-map     # batch resolve (async, streamed progress)
GET  /api/v1/mapping/stats         # dashboard aggregates
POST /api/v1/validation/validate   # run validation rules
POST /api/v1/pipeline/run          # execute a data-quality pipeline
GET  /api/v1/database/status       # source health
```

**Example — single mapping**

```bash
curl -X POST http://localhost:3000/api/v1/mapping/map \
  -H "Content-Type: application/json" \
  -d '{ "sourceId": "P04637", "sourceDB": "UniProt", "targetDB": "NCBIGene", "priority": "biothings" }'
```

**Realtime (Socket.IO):** `batch:progress`, `validation:update`, `pipeline:update`, `mapping:update`.

---

## Status & roadmap

> **Honest status:** BioNexus is a portfolio / learning project. The backend, database schema, Docker environment, mapping flow, and dashboard are implemented; it is **not currently deployed to a public URL** because the full stack requires a running backend, Postgres, and Redis. The frontend's **demo mode** is fully functional and is the recommended way to explore the UI.

Implemented
- ✅ Single identifier mapping (BioThings Explorer + direct connectors)
- ✅ Analytics dashboard with live aggregates
- ✅ Database status monitor
- ✅ JWT auth, rate limiting, multi-level caching
- ✅ Dockerized full-stack environment
- ✅ Standalone frontend demo mode

In progress / planned
- ⏳ Batch mapping UI (backend endpoint exists)
- ⏳ Validation rule builder and reports UI
- ⏳ Visual pipeline composer with scheduling
- ⏳ Automated test coverage and CI

---

## Acknowledgments

- [BioThings Explorer](https://biothings.io/) for the federated biomedical knowledge graph.
- UniProt, NCBI, Ensembl, ChEMBL, PubChem, HGNC, and KEGG for their public data.

<div align="center"><sub>Built by Shaheer Alam Khan · MIT License</sub></div>
