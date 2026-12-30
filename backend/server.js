import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import workspaceRoutes from './routes/workspace.routes.js';
import accountRoutes from './routes/account.routes.js';
import contentRoutes from './routes/content.routes.js';
import meetingRoutes from './routes/meeting.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import { sendTemporaryPasswordEmail } from './utils/sendEmail.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // real visitor IPs behind load balancer / reverse proxy

// Distributed request correlation & lightweight security headers
app.use((req, res, next) => {
  const incomingId = req.get('x-request-id');
  const requestId =
    incomingId && incomingId.length <= 128 ? incomingId : crypto.randomUUID();
  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const allowedOrigins = (process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((v) => v.trim());

app.use(
  cors({
    origin: allowedOrigins,
    exposedHeaders: ['X-Request-Id']
  })
);
app.use(express.json({ limit: '32kb' }));

// Liveness & readiness probes for load balancers / Kubernetes / orchestrators
app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    status: 'ok',
    pid: process.pid,
    uptimeSec: Math.floor(process.uptime())
  });
});

app.get('/api/ready', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ready' : 'unavailable',
    dbState: mongoose.connection.readyState,
    pid: process.pid
  });
});

// Optional test endpoint guarded strictly by TEST_KEY header (returns 401 if TEST_KEY is unset)
app.post('/test-temp-password', async (req, res) => {
  if (!process.env.TEST_KEY || req.get('x-test-key') !== process.env.TEST_KEY) {
    return res.sendStatus(401);
  }
  if (!process.env.TEST_EMAIL) {
    return res.status(400).json({ sent: false, message: 'TEST_EMAIL is not configured.' });
  }
  const password = crypto.randomBytes(9).toString('base64url');
  try {
    const result = await sendTemporaryPasswordEmail(process.env.TEST_EMAIL, password);
    res.json(result);
  } catch (err) {
    console.error('Test email failed:', err.message);
    res.status(500).json({ sent: false });
  }
});

// Rate limits tuned per surface (swap store to Redis in multi-node production)
const makeLimiter = (windowMs, max, skip) =>
  rateLimit({
    windowMs,
    max,
    skip,
    standardHeaders: true,
    legacyHeaders: false
  });

app.use('/api/auth', makeLimiter(15 * 60 * 1000, 60, (req) => req.path === '/me' || req.path === '/forgot-password'), authRoutes);
app.use('/api/admin', makeLimiter(15 * 60 * 1000, 120), adminRoutes);
app.use('/api/account', makeLimiter(15 * 60 * 1000, 60), accountRoutes);
app.use('/api/workspace', makeLimiter(60 * 1000, 240));
app.use('/api/workspace', workspaceRoutes);
app.use('/api/workspace/notifications', notificationRoutes);
app.use('/api/workspace/meetings', meetingRoutes);
app.use('/api/workspace', contentRoutes);

app.use((err, req, res, _next) => {
  console.error(`[${req?.id || 'no-id'}]`, err);
  res.status(err.status || 500).json({
    message: err.status ? err.message : 'Internal server error.',
    requestId: req?.id
  });
});

const port = Number(process.env.PORT) || 5000;
const mongoOptions = {
  dbName: process.env.MONGO_DB_NAME || 'vynexConnect',
  maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE) || 50,
  minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE) || 5,
  serverSelectionTimeoutMS: 8000,
  socketTimeoutMS: 45000
};

let server;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received — draining connections…`);

  const forceTimer = setTimeout(() => {
    console.error('Forced exit after shutdown timeout');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.close(false);
    console.log('Graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    console.error('Shutdown error:', err.message);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
mongoose
  .connect(mongoUri, mongoOptions)
  .then(() => {
    console.log(`MongoDB connected → db: ${mongoose.connection.name} (worker ${process.pid})`);
    server = app.listen(port, () => console.log(`VYNEX API running on ${port} (pid ${process.pid})`));
    server.keepAliveTimeout = 65000; // slightly above typical ALB 60s idle timeout
    server.headersTimeout = 66000;
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
