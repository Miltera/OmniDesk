import { UserService } from '../services/user.service.js';
import { requireRole } from '../middlewares/rbac.js';
import { z } from 'zod';

const createUserSchema = z.object({
  name: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres'),
  email: z.string().email('Email inválido'),
  password: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres'),
  role: z.enum(['admin', 'client', 'operator'], {
    errorMap: () => ({ message: 'Role inválida. Use: admin, client ou operator' })
  }),
  companyId: z.number().optional().nullable(),
  avatarUrl: z.string().url('URL do avatar inválida').optional().nullable(),
  isActive: z.boolean().default(true)
});

const updateUserSchema = z.object({
  name: z.string().min(3).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  role: z.enum(['admin', 'client', 'operator']).optional(),
  companyId: z.number().optional().nullable(),
  avatarUrl: z.string().url().optional().nullable(),
  isActive: z.boolean().optional()
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Senha atual é obrigatória'),
  newPassword: z.string().min(6, 'Nova senha deve ter pelo menos 6 caracteres')
});

export default async function userRoutes(fastify, options) {
  
  // ========================================
  // ROTAS DE CONSULTA (Todos autenticados)
  // ========================================

  /**
   * Listar todos os usuários
   * Acesso: Todos autenticados, mas com filtros por role
   */
  fastify.get('/', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const { 
        search, 
        role, 
        companyId,
        isActive, 
        limit = 50, 
        offset = 0 
      } = request.query;

      let filters = {
        search,
        role,
        isActive: isActive === 'true' ? true : isActive === 'false' ? false : undefined,
        limit: parseInt(limit),
        offset: parseInt(offset)
      };

      // Operadores e clientes só veem usuários da própria empresa
      if (currentUser.role !== 'admin') {
        filters.companyId = currentUser.companyId;
      } else if (companyId !== undefined) {
        filters.companyId = companyId === 'null' ? null : parseInt(companyId);
      }

      const users = await UserService.findAll(filters);

      return {
        users,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: users.length
        }
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Buscar usuário por ID
   * Acesso: Todos autenticados
   */
  fastify.get('/:id', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const userId = parseInt(request.params.id);

      const user = await UserService.findByIdWithCompany(userId);

      if (!user) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Usuário não encontrado'
        });
      }

      // Operadores e clientes só podem ver usuários da própria empresa
      if (currentUser.role !== 'admin') {
        if (user.companyId !== currentUser.companyId) {
          return reply.code(403).send({
            error: 'Forbidden',
            message: 'Você só pode visualizar usuários da sua empresa'
          });
        }
      }

      return { user };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Buscar usuário com estatísticas
   * Acesso: Todos autenticados
   */
  fastify.get('/:id/stats', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const userId = parseInt(request.params.id);

      const user = await UserService.findByIdWithCompany(userId);

      if (!user) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Usuário não encontrado'
        });
      }

      // Verificar permissão
      if (currentUser.role !== 'admin' && user.companyId !== currentUser.companyId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Acesso negado'
        });
      }

      const stats = await UserService.getUserStats(userId);

      return {
        user: {
          ...user,
          stats
        }
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Obter perfil do usuário logado
   * Acesso: Todos autenticados
   */
  fastify.get('/me/profile', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const user = await UserService.findByIdWithCompany(currentUser.id);

      return { user };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Contar usuários por role
   * Acesso: Apenas Admin
   */
  fastify.get('/stats/by-role', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const counts = await UserService.countByRole();

      return { counts };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Listar usuários deletados
   * Acesso: Apenas Admin
   */
  fastify.get('/deleted/list', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const { limit = 50, offset = 0 } = request.query;

      const users = await UserService.findDeleted({
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      return {
        users,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: users.length
        }
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  // ========================================
  // ROTAS DE MODIFICAÇÃO (Apenas Admin)
  // ========================================

  /**
   * Criar novo usuário
   * Acesso: Apenas Admin
   */
  fastify.post('/', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const data = createUserSchema.parse(request.body);

      // Validação adicional
      const validation = UserService.validateUserData(data);
      if (!validation.isValid) {
        return reply.code(400).send({
          error: 'Validation Error',
          message: validation.errors.join(', ')
        });
      }

      // Verificar se email já existe
      const emailExists = await UserService.emailExists(data.email);
      if (emailExists) {
        return reply.code(400).send({
          error: 'Validation Error',
          message: 'Email já está em uso'
        });
      }

      const user = await UserService.create(data);

      return reply.code(201).send({ 
        user,
        message: 'Usuário criado com sucesso'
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

  /**
   * Atualizar usuário
   * Acesso: Apenas Admin
   */
  fastify.patch('/:id', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const userId = parseInt(request.params.id);
      const data = updateUserSchema.parse(request.body);

      // Verificar se usuário existe
      const exists = await UserService.exists(userId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Usuário não encontrado'
        });
      }

      // Verificar se email já existe (se estiver sendo alterado)
      if (data.email) {
        const emailExists = await UserService.emailExists(data.email, userId);
        if (emailExists) {
          return reply.code(400).send({
            error: 'Validation Error',
            message: 'Email já está em uso'
          });
        }
      }

      // Validação adicional
      const validation = UserService.validateUserData(data, true);
      if (!validation.isValid) {
        return reply.code(400).send({
          error: 'Validation Error',
          message: validation.errors.join(', ')
        });
      }

      const user = await UserService.update(userId, data);

      return { 
        user,
        message: 'Usuário atualizado com sucesso'
      };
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

  /**
   * Deletar usuário (soft delete)
   * Acesso: Apenas Admin
   */
  fastify.delete('/:id', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const userId = parseInt(request.params.id);
      const currentUser = request.currentUser;

      // Impedir que o admin delete a si mesmo
      if (userId === currentUser.id) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Você não pode deletar seu próprio usuário'
        });
      }

      // Verificar se usuário existe
      const exists = await UserService.exists(userId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Usuário não encontrado'
        });
      }

      const user = await UserService.softDelete(userId);

      return { 
        user,
        message: 'Usuário deletado com sucesso (soft delete)'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Restaurar usuário deletado
   * Acesso: Apenas Admin
   */
  fastify.post('/:id/restore', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const userId = parseInt(request.params.id);

      const user = await UserService.restore(userId);

      if (!user) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Usuário não encontrado'
        });
      }

      return { 
        user,
        message: 'Usuário restaurado com sucesso'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Deletar usuário permanentemente (hard delete)
   * Acesso: Apenas Admin
   */
  fastify.delete('/:id/permanent', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const userId = parseInt(request.params.id);
      const currentUser = request.currentUser;
      const { confirm } = request.query;

      // Impedir que o admin delete a si mesmo
      if (userId === currentUser.id) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Você não pode deletar seu próprio usuário'
        });
      }

      // Requer confirmação explícita
      if (confirm !== 'true') {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Para deletar permanentemente, adicione ?confirm=true à URL'
        });
      }

      const user = await UserService.hardDelete(userId);

      if (!user) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Usuário não encontrado'
        });
      }

      return { 
        message: 'Usuário deletado permanentemente. Esta ação não pode ser desfeita.'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Ativar/Desativar usuário
   * Acesso: Apenas Admin
   */
  fastify.post('/:id/toggle-active', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const userId = parseInt(request.params.id);
      const currentUser = request.currentUser;

      // Impedir que o admin desative a si mesmo
      if (userId === currentUser.id) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Você não pode alterar o status do seu próprio usuário'
        });
      }

      const user = await UserService.toggleActive(userId);

      if (!user) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Usuário não encontrado'
        });
      }

      return { 
        user,
        message: `Usuário ${user.isActive ? 'ativado' : 'desativado'} com sucesso`
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  // ========================================
  // ROTAS DE ALTERAÇÃO PRÓPRIA (Usuário logado)
  // ========================================

  /**
   * Alterar própria senha
   * Acesso: Todos autenticados
   */
  fastify.post('/me/change-password', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const data = changePasswordSchema.parse(request.body);

      await UserService.changePassword(
        currentUser.id,
        data.currentPassword,
        data.newPassword
      );

      return { 
        message: 'Senha alterada com sucesso'
      };
    } catch (error) {
      if (error.name === 'ZodError') {
        return reply.code(400).send({
          error: 'Validation Error',
          details: error.errors
        });
      }

      if (error.message === 'Senha atual incorreta') {
        return reply.code(400).send({
          error: 'Bad Request',
          message: error.message
        });
      }
      
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Atualizar próprio perfil (dados limitados)
   * Acesso: Todos autenticados
   */
  fastify.patch('/me/profile', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      
      // Usuários só podem atualizar nome e avatar
      const allowedFields = ['name', 'avatarUrl'];
      const data = {};
      
      for (const field of allowedFields) {
        if (request.body[field] !== undefined) {
          data[field] = request.body[field];
        }
      }

      if (Object.keys(data).length === 0) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Nenhum campo válido para atualizar'
        });
      }

      const user = await UserService.update(currentUser.id, data);

      return { 
        user,
        message: 'Perfil atualizado com sucesso'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });
}