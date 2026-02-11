import { AuthService } from '../services/auth.service.js';
import { z } from 'zod';

const registerSchema = z.object({
  name: z.string().min(3),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(['admin', 'client', 'operator']),
  companyId: z.number().optional()
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string()
});

export default async function authRoutes(fastify, options) {
  // Registro de usuário
  fastify.post('/register', async (request, reply) => {
    try {
      const data = registerSchema.parse(request.body);

      // Validar que cliente/operador tenham companyId
      if ((data.role === 'client' || data.role === 'operator') && !data.companyId) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Clients and operators must have a companyId'
        });
      }

      const user = await AuthService.register(data);
      const token = fastify.jwt.sign({ 
        id: user.id, 
        email: user.email,
        role: user.role 
      });

      return reply.code(201).send({
        user,
        token
      });
    } catch (error) {
      if (error.name === 'ZodError') {
        return reply.code(400).send({
          error: 'Validation Error',
          details: error.errors
        });
      }
      
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  // Login
  fastify.post('/login', async (request, reply) => {
    try {
      const { email, password } = loginSchema.parse(request.body);

      const user = await AuthService.login(email, password);
      const token = fastify.jwt.sign({ 
        id: user.id, 
        email: user.email,
        role: user.role 
      });

      return {
        user,
        token
      };
    } catch (error) {
      if (error.name === 'ZodError') {
        return reply.code(400).send({
          error: 'Validation Error',
          details: error.errors
        });
      }

      if (error.message === 'Invalid credentials' || error.message === 'User account is inactive') {
        return reply.code(401).send({
          error: 'Unauthorized',
          message: error.message
        });
      }
      
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  // Verificar token
  fastify.get('/me', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    return {
      user: AuthService.sanitizeUser(request.currentUser)
    };
  });
}