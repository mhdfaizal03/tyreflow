# TyreFlow ERP — Agent Rules & Architecture Guardrails

TyreFlow ERP is a multi-tenant Tyre Shop & Fleet ERP using **Vercel Services** (`client/` Vite SPA + `server/` Express/Mongoose API + `mcp-app/` local MCP Quick Panel).

## 1. Multi-Tenant Isolation (Strict Invariant)

- Every operational record (`User`, `Product`, `StockLedger`, `Customer`, `Supplier`, `Sale`, `SalesReturn`, `Purchase`, `PurchaseReturn`, `PartyPayment`, `Expense`, `CashBankEntry`, `BackupRecord`, `Counter`) belongs to a `BusinessProfile` via `company: ObjectId`.
- `requireAuth` attaches `req.user` and `req.companyId` (`user.company`).
- **NEVER** use bare `Model.findById(id)`, `Model.findByIdAndUpdate(id, ...)`, or `Model.findByIdAndDelete(id)` on tenant-scoped collections. Always filter with `{ _id: id, company: req.companyId }`.
- Always scope `.aggregate(...)` pipelines with an initial `$match: { company: new mongoose.Types.ObjectId(req.companyId) }`.
- Load the active company profile with `BusinessProfile.findById(req.companyId)` (never `singletonKey`).
- Pass `req.companyId` first to `nextSequence(req.companyId, prefix, session, includeYear)` and `company: req.companyId` to `recordCashBankEntry(...)` / `getLiveCashBankBalances(req.companyId)`.

## 2. Vercel Services & Serverless Rules

- Root `vercel.json` runs in **Vercel Services** mode with `services.client` (`root: "client"`, `framework: "vite"`) and `services.server` (`root: "server"`, `framework: "express"`, `entrypoint: "src/vercel.js"`), routed via `/api/(.*)` -> `server` and `/(.*)` -> `client` (with `client/vercel.json` handling SPA fallback).
- `server/src/vercel.js` must export `default app` (`express`), running cached `await connectDB()` + `await ensureMultiTenantMigrationOnce()` before `globalThis.__tyreflowApp`, without calling `app.listen()`.
- `connectDB()` caches `{ conn, promise }` on `globalThis.__tyreflowMongoose`.
- **No persistent local disk writes**: Vercel `/var/task` is read-only. Store backups in MongoDB (`BackupRecord.snapshotJson`), treat `/tmp` disk writes as non-fatal fallbacks, and upload all images directly to Cloudinary (`server/src/utils/cloudinary.js`).
- Scheduled backups run via `GET`/`POST /api/v1/cron/backups`, authenticated via `Authorization: Bearer <CRON_SECRET>`.
- Keep `ensureMultiTenantMigration()` gated by `_tyreflow_meta` (`multi_tenant_v2`) so serverless cold starts stay single-query fast; bump the key only when schema indexes change.

## 3. HTTP & Client Cache Rules

- All `/api/*` responses must carry `Cache-Control: no-store, private` and `Vary: Authorization` so CDN/browser caches never leak tenant data across logins.
- `client/src/lib/api.js` deduplicates concurrent `GET` requests and caches short-TTL `GET` reads keyed by token + path. Any `POST`/`PUT`/`PATCH`/`DELETE`, `setToken(...)`, or `tyreflow:unauthorized` must invoke `clearApiCache()`.
- Keep `client/src/App.jsx` pages lazy-loaded via `React.lazy`, never block unauthenticated initial visits behind full-dashboard skeletons, and clear `tyreflow_session_hint` alongside `clearApiCache()` on logout/`401`.

## 4. SDLC Verification Gates

Before marking work complete or deploying:
1. Run `npm run check` (syntax validation across `server/src`, `server/tests`, `client/vite.config.js`, and `.agents/scripts`).
2. Run `npm run build` (`client` production Vite build).
3. Run `npm run test:unit` (GST engine + Cloudinary utils unit tests), and `npm --prefix server test` when MongoDB Atlas access is available.
4. Never commit or print secrets (`.env`, `server/.env`, `CLOUDINARY_API_SECRET`, `MONGO_URI`, `JWT_SECRET`, `CRON_SECRET`).
