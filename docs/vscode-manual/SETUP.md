# VS Code & Local Windows/Linux/macOS Setup Manual

## 1. Prerequisites
1. Install **Node.js 22 LTS** (`node -v`).
2. Install **Docker Desktop** (recommended for PostgreSQL + PostGIS + Redis) OR local PostgreSQL 16 + PostGIS.
3. Open this folder in **Visual Studio Code** and install recommended extensions when prompted (`.vscode/extensions.json`).

## 2. Environment Configuration
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Configure `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`, and `AUTH_TOKEN_SECRET`.

## 3. Start Database & Run Migrations
```bash
docker compose up -d
npm install
npm run db:push
```

## 4. Start Full-Stack App & Run Tests
```bash
npm run dev
npm test
```
Open `http://localhost:3000`. On first launch, use the **Initialize Platform Super Admin** banner to claim your root administrator account.
