# INVENTRIX

**Intelligence Behind Every Inventory.**

AI-Powered Warehouse Management & Procurement Automation Platform.

## Repository Structure

- `web/` — Unified Next.js (App Router) web dashboard and REST API backend (TypeScript strict, Tailwind CSS, Prisma, PostgreSQL + pgvector).
- `ai/` — Python AI & Automation service (FastAPI, Gemini, pgvector RAG, OpenCV/YOLO product recognition, scikit-learn forecasting, Google OR-Tools optimization, provider-independent Voice Procurement + Simulator).
- `app/` — React Native Expo mobile application for warehouse operators (Barcode scanning, offline SQLite scan queue, idempotent sync, picking workflows).
- `docker-compose.yml` — PostgreSQL (`pgvector/pgvector:pg16`) and Redis (`redis:7-alpine`).

## Quick Start (Phase 1)

1. Copy `.env.example` to `.env` in `web/` and `ai/` as needed.
2. Start PostgreSQL & Redis:
   ```bash
   docker compose up -d
   ```
3. Run Next.js web + API:
   ```bash
   cd web
   pnpm install
   npx prisma migrate dev
   pnpm dev
   ```
4. Run AI service:
   ```bash
   cd ai
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```
