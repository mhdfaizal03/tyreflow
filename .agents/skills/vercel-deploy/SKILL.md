---
name: vercel-deploy
description: >-
  Deployment checklist and operational runbook for deploying TyreFlow ERP to Vercel
  (monorepo serverless API + Vite SPA, environment variables, MongoDB Atlas network access,
  cron backups, and rollback verification).
---

# TyreFlow ERP — Vercel Deployment Checklist

Use this skill whenever preparing, configuring, verifying, or troubleshooting a Vercel deployment for TyreFlow ERP.

## 1. Monorepo Architecture & Routing

- **API Entry**: `api/index.js` (ESM wrapper via `api/package.json` `"type": "module"`) imports only relative `../server/src/...` modules, awaits `connectDB()` + `ensureMultiTenantMigrationOnce()`, and delegates to cached `globalThis.__tyreflowApp`.
- **Routing (`vercel.json`)**:
  - `/api/(.*)` rewrites to `/api/index.js` (`functions["api/index.js"].includeFiles = "server/src/**"`).
  - All non-asset SPA routes rewrite to `/index.html`.
  - `/assets/(.*)` uses immutable 1-year caching; `/index.html` and `/` use `no-cache, no-store, must-revalidate`; `/api/(.*)` uses `no-store, private` + `Vary: Authorization`.
- **Static build**: `buildCommand` runs `npm run vercel-build` (`client/dist`).
- **Ignore rules**: `.vercelignore` excludes `.git`, `.agents`, `.github`, `mcp-app`, `server/backups`, `.env`, `server/.env`, logs, and docs.

## 2. Required Environment Variables (Vercel Project Settings)

Set these for **Production** (and **Preview** as needed):

| Variable | Purpose | Notes |
| :------- | :------ | :---- |
| `MONGO_URI` | MongoDB Atlas connection string | Include DB name & `retryWrites=true&w=majority` |
| `JWT_SECRET` | Auth JWT signing secret | Strong random 32+ char secret |
| `CRON_SECRET` | Protects `/api/v1/cron/backups` | Vercel sends `Authorization: Bearer <CRON_SECRET>` |
| `CLIENT_URL` | Allowed CORS origins | Comma-separated origin list (optional for same-origin Vercel) |
| `CLOUDINARY_CLOUD_NAME` | Media cloud name | Required for product, logo, and avatar uploads |
| `CLOUDINARY_API_KEY` | Media upload API key | Server-side only |
| `CLOUDINARY_API_SECRET` | Media upload signing secret | Server-side only; never expose to `client/` |
| `VITE_API_URL` | Optional split-origin API URL | Leave empty for same-origin `/api/v1` |

## 3. MongoDB Atlas Network Access

- Vercel serverless IPs are dynamic: allow `0.0.0.0/0` in **MongoDB Atlas -> Network Access** (or configure Vercel Secure Compute / Atlas Peering) and enforce strong DB user credentials + TLS.

## 4. Pre-Deploy Verification

1. Run `npm run check` (server, `api/index.js`, and `vite.config.js` syntax checks).
2. Validate JSON syntax on `vercel.json` and `.agents/hooks.json`.
3. Run `npm run build` and `npm run test:unit` (plus `npm --prefix server test` if Atlas is reachable).

## 5. Post-Deploy & Cron Verification

1. Check `GET https://<domain>/api/v1/health`:
   - Expect `200` JSON `{ ok: true, ... }`.
   - Confirm response headers contain `Cache-Control: no-store, private` and `Vary: Authorization`.
2. Check SPA deep link (e.g. `https://<domain>/login` or `/register`) loads `index.html` without 404.
3. Verify `GET /api/v1/cron/backups`:
   - Without/invalid bearer token -> `401`.
   - With `Authorization: Bearer <CRON_SECRET>` -> `200` and creates MongoDB-backed `BackupRecord` (`snapshotJson`) for active companies.

## 6. Rollback Procedure

- In Vercel Dashboard -> **Deployments**, locate the previous healthy deployment and click **Instant Rollback** (or run `vercel rollback <deployment-url>`).
- Keep database migrations (`ensureMultiTenantMigrationOnce()`) idempotent and backward-compatible so rollbacks do not break schema reads.
