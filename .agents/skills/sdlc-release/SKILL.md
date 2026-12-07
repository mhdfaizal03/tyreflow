---
name: sdlc-release
description: >-
  End-to-end SDLC release runbook for TyreFlow ERP: planning, multi-tenant & cache audit,
  static checks, Vite build, unit & Atlas integration tests, preview validation, and production release.
---

# TyreFlow ERP — SDLC Release Workflow

Follow this staged release pipeline for every feature or bugfix shipped to production.

## Stage 1: Plan & Scope Check

1. Confirm touched files stay within intended ownership (`server/`, `api/`, `client/`, or `mcp-app/`).
2. Verify multi-tenant isolation on any backend change:
   - All queries, updates, deletes, and `$match` aggregations filter by `req.companyId` (`ObjectId`).
   - No bare `findById` / `findByIdAndUpdate` / `findByIdAndDelete` on operational models.
   - `nextSequence(req.companyId, ...)` and `recordCashBankEntry({ company: req.companyId, ... })` receive `companyId`.
3. Verify serverless & cache discipline:
   - No reliance on local disk persistence (`/var/task` is read-only on Vercel).
   - Tenant API routes stay behind `Cache-Control: no-store, private` + `Vary: Authorization`.
   - Client mutations clear the short-TTL GET cache (`clearApiCache()`).

## Stage 2: Static & Build Gates

Run from the repository root:

```bash
npm run check
node -e "for (const f of ['vercel.json', '.agents/hooks.json']) JSON.parse(require('fs').readFileSync(f, 'utf8'))"
npm run build
npm --prefix mcp-app run build
```

All commands must exit `0` with zero syntax or Vite bundling errors.

## Stage 3: Automated Tests

1. Unit tests (no network required):
   ```bash
   npm run test:unit
   ```
2. Full MongoDB Atlas E2E integration suite (when Atlas network access & `MONGO_URI` are available):
   ```bash
   npm --prefix server test
   ```
3. MCP app tests (when localhost socket binding is permitted):
   ```bash
   npm --prefix mcp-app test
   ```

## Stage 4: Preview Verification

1. Push feature branch / open PR targeting `main`.
2. Confirm GitHub Actions **CI** (`ci.yml`) passes cleanly.
3. On Vercel Preview deployment (via PR or `vercel-deploy.yml`), verify:
   - Sign-in, company registration (`/register`), and tenant isolation.
   - Cloudinary upload (product image, company logo, staff avatar) and print preview.
   - Mobile viewport layout (topbar alerts, search popover, section tabs, modals).

## Stage 5: Production Release

1. Merge PR into `main` after review and passing checks.
2. Monitor `.github/workflows/vercel-deploy.yml` `--prod` deploy or Vercel Git integration.
3. Smoke-test `GET /api/v1/health`, `/login`, and `/api/v1/cron/backups` (with `CRON_SECRET`), and verify no elevated 5xx logs in Vercel Runtime Logs.
