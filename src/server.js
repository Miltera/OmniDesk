import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { authenticate } from './middlewares/auth.js';

// Routes
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import projectRoutes from './routes/projects.js';
import ticketRoutes from './routes/tickets.js';
import notificationRoutes from './routes/notifications.js';
import companiesRoutes from './routes/companies.js';

const fastify = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
    transport: {
      target: 'pino-pretty',
      options: {
        translateTime: 'HH:MM:ss Z',
        ignore: 'pid,hostname'
      }
    }
  }
});

// Register plugins
await fastify.register(cors, {
  origin: true,
  credentials: true
});

await fastify.register(jwt, {
  secret: process.env.JWT_SECRET || 'your-super-secret-key-change-in-production',
  sign: {
    expiresIn: process.env.JWT_EXPIRATION || '7d'
  }
});

// Decorar fastify com o middleware de autenticação
fastify.decorate('authenticate', authenticate);

// Health check
fastify.get('/health', async (request, reply) => {
  return { 
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  };
});

// Register routes
await fastify.register(authRoutes, { prefix: '/api/auth' });
await fastify.register(userRoutes, { prefix: '/api/users' });
await fastify.register(projectRoutes, { prefix: '/api/projects' });
await fastify.register(ticketRoutes, { prefix: '/api/tickets' });
await fastify.register(notificationRoutes, { prefix: '/api/notifications' });
await fastify.register(companiesRoutes, { prefix: '/api/companies' });

// 404 handler
fastify.setNotFoundHandler((request, reply) => {
  reply.code(404).send({
    error: 'Not Found',
    message: `Route ${request.method} ${request.url} not found`,
    statusCode: 404
  });
});

// Error handler
fastify.setErrorHandler((error, request, reply) => {
  fastify.log.error(error);

  const statusCode = error.statusCode || 500;
  
  reply.code(statusCode).send({
    error: error.name || 'Internal Server Error',
    message: error.message,
    statusCode
  });
});

// Start server
const start = async () => {
  try {
    const port = process.env.PORT || 3000;
    const host = process.env.HOST || '0.0.0.0';
    
    await fastify.listen({ port, host });
    
    console.log(`
╔══════════════════════════════════════════════════════╗
║                                                      ║
║   🚀 Server running at http://${host}:${port}      ║
║                                                      ║
║   📚 API Documentation:                              ║
║   - Health: GET /health                              ║
║   - Auth: POST /api/auth/login                       ║
║   - Companies: GET /api/companies                    ║
║   - Users: GET /api/users                            ║
║   - Projects: GET /api/projects                      ║
║   - Tickets: GET /api/tickets                        ║
║   - Notifications: GET /api/notifications            ║
║                                                      ║
╚══════════════════════════════════════════════════════╝
    `);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

// Graceful shutdown
const closeGracefully = async (signal) => {
  console.log(`\n Received signal to terminate: ${signal}`);
  await fastify.close();
  process.exit(0);
};

process.on('SIGINT', closeGracefully);
process.on('SIGTERM', closeGracefully);

start();