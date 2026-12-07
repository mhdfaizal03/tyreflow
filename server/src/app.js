import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import mongoose from 'mongoose';

import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import stockRoutes from './routes/stockRoutes.js';
import saleRoutes from './routes/saleRoutes.js';
import salesReturnRoutes from './routes/salesReturnRoutes.js';
import purchaseRoutes from './routes/purchaseRoutes.js';
import purchaseReturnRoutes from './routes/purchaseReturnRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import supplierRoutes from './routes/supplierRoutes.js';
import expenseRoutes from './routes/expenseRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import searchRoutes from './routes/searchRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import cronRoutes from './routes/cronRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';

function getCorsOrigin() {
  const hasOriginConfig = Boolean(
    process.env.CLIENT_URL || process.env.VERCEL_URL || process.env.VERCEL_BRANCH_URL
  );
  if (!hasOriginConfig) return true;

  const origins = new Set(['http://localhost:5173']);
  if (process.env.CLIENT_URL) {
    for (const item of process.env.CLIENT_URL.split(',')) {
      const cleaned = item.trim().replace(/\/+$/, '');
      if (cleaned) origins.add(cleaned);
    }
  }
  if (process.env.VERCEL_URL) {
    origins.add(`https://${process.env.VERCEL_URL.trim()}`);
  }
  if (process.env.VERCEL_BRANCH_URL) {
    origins.add(`https://${process.env.VERCEL_BRANCH_URL.trim()}`);
  }
  return Array.from(origins);
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: getCorsOrigin(),
      credentials: true,
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Vary', 'Authorization');
    next();
  });

  app.get('/api/v1/health', (_req, res) => {
    const dbState = mongoose.connection.readyState;
    res.json({
      ok: dbState === 1,
      dbState,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/products', productRoutes);
  app.use('/api/v1/stocks', stockRoutes);
  app.use('/api/v1/sales', saleRoutes);
  app.use('/api/v1/sales-returns', salesReturnRoutes);
  app.use('/api/v1/purchases', purchaseRoutes);
  app.use('/api/v1/purchase-returns', purchaseReturnRoutes);
  app.use('/api/v1/customers', customerRoutes);
  app.use('/api/v1/suppliers', supplierRoutes);
  app.use('/api/v1/expenses', expenseRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/settings', settingsRoutes);
  app.use('/api/v1/search', searchRoutes);
  app.use('/api/v1/uploads', uploadRoutes);
  app.use('/api/v1/cron', cronRoutes);

  // Serve built React app in production when client/dist exists (non-Vercel)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (!process.env.VERCEL && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use(errorHandler);
  return app;
}
