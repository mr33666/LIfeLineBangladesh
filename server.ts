import http from 'http';
import path from 'path';
import express from 'express';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import 'dotenv/config';
import { createServer as createViteServer } from 'vite';
import authRoutes from './src/server/routes/auth.ts';
import rbacRoutes from './src/server/routes/rbac.ts';
import { createBangladeshRouter } from './src/server/routes/bangladesh.ts';
import { verifyAccessToken } from './src/server/security.ts';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: false },
  });

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: false,
    }),
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        service: 'lifeline-bd-api',
        status: 'ready',
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1', createBangladeshRouter(io));
  app.use('/api/v1', rbacRoutes);

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token === 'string') {
      const payload = verifyAccessToken(token);
      if (payload) {
        socket.data.userId = payload.sub;
        return next();
      }
    }
    return next(new Error('Unauthorized socket connection'));
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as number | undefined;
    if (userId) {
      socket.join(`user:${userId}`);
      socket.join('ambulance_tracking');
    }
  });

  app.use(
    '/src/assets/images',
    express.static(path.resolve(process.cwd(), 'src/assets/images')),
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`LifeLine Bangladesh server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
