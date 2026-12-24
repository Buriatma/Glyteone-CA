# GlyteOne-CA

Standalone Chartered Accountant Practice Management & Client Portal (`ca.glyte.one`).

> **API note:** This app connects to the CA routes (`/api/ca/*`, `/api/auth/*`) hosted by **Glyte-ERP's backend** because those routes operate directly on the ERP's PostgreSQL database (companies, invoices, GST filings, and CA invitations).

## Local Development

1. Copy `.env.example` to `.env.local` and adjust URLs if needed (defaults match local ports: Auth `5175`, Books `5173`, Upgrades `4321`, ERP API `8000`).
2. Start `Glyte-ERP` backend on `http://localhost:8000`.
3. Install & run:

```bash
npm install
npm run dev
```

Runs on `http://localhost:5176`.

## Production / Dokploy Deployment

Use the included `Dockerfile` and `docker-compose.yml` with the shared `dokploy-network` and configure:

- `VITE_GLYTEONE_LOGIN_URL=https://auth.glyte.one`
- `VITE_BOOKS_APP_URL=https://books.glyte.one`
- `VITE_UPGRADES_URL=https://glyte.one/upgrades`
- `VITE_API_BASE_URL=/api`
- `API_UPSTREAM=erp-stack-api:8000` (or set `VITE_API_BASE_URL=https://books.glyte.one/api` and add `https://ca.glyte.one` to `CORS_ORIGINS` on `Glyte-ERP`)

Ensure `CA_APP_ORIGIN=https://ca.glyte.one` is set on `GlyteOne-Login` and included in `TRUSTED_ORIGINS`.
