# TyreFlow ERP — Gemini Workspace Instructions

Follow all invariants defined in `AGENTS.md`:

- **Multi-tenant safety**: Scope every MongoDB query, create, update, delete, sequence counter (`nextSequence(req.companyId, ...)`), cash/bank helper, and `$match` aggregation stage by `req.companyId`. Never use bare `findById` on operational models.
- **Serverless & Services compatibility**: Keep `vercel.json` in Services mode (`client` + `server` with `server/src/vercel.js` default-exporting Express `app`), cached `connectDB()` + `ensureMultiTenantMigrationOnce()`, MongoDB-backed `BackupRecord.snapshotJson`, and Cloudinary media storage (never rely on local filesystem persistence).
- **Cache discipline**: Keep `/api/*` on `Cache-Control: no-store, private` + `Vary: Authorization`, and preserve mutation-triggered `clearApiCache()` invalidation in `client/src/lib/api.js`.
- **Verification**: Run `npm run check`, `npm run build`, and `npm run test:unit` (plus `npm --prefix server test` for Atlas E2E verification) before final handoff.
- **Workspace skills**: Use `.agents/skills/vercel-deploy/SKILL.md` for Vercel deployment checklists and `.agents/skills/sdlc-release/SKILL.md` for release workflows.
