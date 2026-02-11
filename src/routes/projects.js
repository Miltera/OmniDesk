import { ProjectService } from '../services/project.service.js';
import { requireRole } from '../middlewares/rbac.js';
import { z } from 'zod';

const createProjectSchema = z.object({
  companyId: z.number().positive('Company ID deve ser positivo'),
  name: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres'),
  description: z.string().optional(),
  status: z.enum(['planning', 'in_progress', 'on_hold', 'completed', 'cancelled']).default('planning'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  startDate: z.string().optional(),
  endDate: z.string().optional()
});

const updateProjectSchema = z.object({
  name: z.string().min(3).optional(),
  description: z.string().optional(),
  status: z.enum(['planning', 'in_progress', 'on_hold', 'completed', 'cancelled']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional()
});

const addMemberSchema = z.object({
  userId: z.number().positive('User ID deve ser positivo'),
  role: z.enum(['manager', 'member', 'viewer']).default('member')
});

const updateMemberRoleSchema = z.object({
  role: z.enum(['manager', 'member', 'viewer'])
});

export default async function projectRoutes(fastify, options) {
  
  // ========================================
  // ROTAS DE CONSULTA (Todos autenticados)
  // ========================================

  /**
   * Listar todos os projetos
   * Acesso: Todos autenticados (filtrado por empresa para não-admins)
   */
  fastify.get('/', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const { 
        search, 
        status, 
        priority,
        companyId,
        limit = 50, 
        offset = 0 
      } = request.query;

      let filters = {
        search,
        status,
        priority,
        limit: parseInt(limit),
        offset: parseInt(offset)
      };

      // Não-admins só veem projetos da própria empresa
      if (currentUser.role !== 'admin') {
        filters.companyId = currentUser.companyId;
      } else if (companyId !== undefined) {
        filters.companyId = parseInt(companyId);
      }

      const projects = await ProjectService.findAllWithDetails(filters);

      return {
        projects,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: projects.length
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
   * Buscar projeto por ID
   * Acesso: Todos autenticados
   */
  fastify.get('/:id', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const projectId = parseInt(request.params.id);

      const project = await ProjectService.findByIdWithDetails(projectId);

      if (!project) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      // Não-admins só podem ver projetos da própria empresa
      if (currentUser.role !== 'admin' && project.companyId !== currentUser.companyId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Você só pode visualizar projetos da sua empresa'
        });
      }

      return { project };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Listar membros do projeto
   * Acesso: Todos autenticados
   */
  fastify.get('/:id/members', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const projectId = parseInt(request.params.id);

      const project = await ProjectService.findById(projectId);

      if (!project) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      // Verificar permissão
      if (currentUser.role !== 'admin' && project.companyId !== currentUser.companyId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Acesso negado'
        });
      }

      const members = await ProjectService.getProjectMembers(projectId);

      return { members };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Listar tickets do projeto
   * Acesso: Todos autenticados
   */
  fastify.get('/:id/tickets', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const projectId = parseInt(request.params.id);
      const { limit = 50, offset = 0 } = request.query;

      const project = await ProjectService.findById(projectId);

      if (!project) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      // Verificar permissão
      if (currentUser.role !== 'admin' && project.companyId !== currentUser.companyId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Acesso negado'
        });
      }

      const tickets = await ProjectService.getProjectTickets(projectId, {
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      return {
        tickets,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: tickets.length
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
   * Listar projetos da empresa
   * Acesso: Todos autenticados
   */
  fastify.get('/company/:companyId', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const companyId = parseInt(request.params.companyId);
      const { limit = 50, offset = 0 } = request.query;

      // Verificar permissão
      if (currentUser.role !== 'admin' && currentUser.companyId !== companyId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Você só pode visualizar projetos da sua empresa'
        });
      }

      const projects = await ProjectService.findByCompany(companyId, {
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      return {
        projects,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: projects.length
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
   * Listar projetos deletados
   * Acesso: Apenas Admin
   */
  fastify.get('/deleted/list', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const { limit = 50, offset = 0 } = request.query;

      const projects = await ProjectService.findDeleted({
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      return {
        projects,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: projects.length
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
   * Contar projetos por status
   * Acesso: Todos autenticados
   */
  fastify.get('/stats/by-status', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const { companyId } = request.query;

      let targetCompanyId = null;

      if (currentUser.role !== 'admin') {
        targetCompanyId = currentUser.companyId;
      } else if (companyId) {
        targetCompanyId = parseInt(companyId);
      }

      const counts = await ProjectService.countByStatus(targetCompanyId);

      return { counts };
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
   * Criar novo projeto
   * Acesso: Apenas Admin
   */
  fastify.post('/', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const currentUser = request.currentUser;
      const data = createProjectSchema.parse(request.body);

      // Validação adicional
      const validation = ProjectService.validateProjectData(data);
      if (!validation.isValid) {
        return reply.code(400).send({
          error: 'Validation Error',
          message: validation.errors.join(', ')
        });
      }

      const project = await ProjectService.create(data, currentUser.id);

      return reply.code(201).send({ 
        project,
        message: 'Projeto criado com sucesso'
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
   * Atualizar projeto
   * Acesso: Apenas Admin
   */
  fastify.patch('/:id', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const projectId = parseInt(request.params.id);
      const data = updateProjectSchema.parse(request.body);

      // Verificar se projeto existe
      const exists = await ProjectService.exists(projectId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      // Validação adicional
      const validation = ProjectService.validateProjectData(data, true);
      if (!validation.isValid) {
        return reply.code(400).send({
          error: 'Validation Error',
          message: validation.errors.join(', ')
        });
      }

      const project = await ProjectService.update(projectId, data);

      return { 
        project,
        message: 'Projeto atualizado com sucesso'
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
   * Deletar projeto (soft delete)
   * Acesso: Apenas Admin
   */
  fastify.delete('/:id', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const projectId = parseInt(request.params.id);

      // Verificar se projeto existe
      const exists = await ProjectService.exists(projectId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      const project = await ProjectService.softDelete(projectId);

      return { 
        project,
        message: 'Projeto deletado com sucesso (soft delete)'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Restaurar projeto deletado
   * Acesso: Apenas Admin
   */
  fastify.post('/:id/restore', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const projectId = parseInt(request.params.id);

      const project = await ProjectService.restore(projectId);

      if (!project) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      return { 
        project,
        message: 'Projeto restaurado com sucesso'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Deletar projeto permanentemente (hard delete)
   * Acesso: Apenas Admin
   */
  fastify.delete('/:id/permanent', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const projectId = parseInt(request.params.id);
      const { confirm } = request.query;

      // Requer confirmação explícita
      if (confirm !== 'true') {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Para deletar permanentemente, adicione ?confirm=true à URL'
        });
      }

      const project = await ProjectService.hardDelete(projectId);

      if (!project) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      return { 
        message: 'Projeto deletado permanentemente. Esta ação não pode ser desfeita.'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Adicionar membro ao projeto
   * Acesso: Apenas Admin
   */
  fastify.post('/:id/members', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const projectId = parseInt(request.params.id);
      const data = addMemberSchema.parse(request.body);

      // Verificar se projeto existe
      const exists = await ProjectService.exists(projectId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Projeto não encontrado'
        });
      }

      const member = await ProjectService.addMember(projectId, data.userId, data.role);

      return reply.code(201).send({ 
        member,
        message: 'Membro adicionado ao projeto com sucesso'
      });
    } catch (error) {
      if (error.message === 'Usuário já é membro deste projeto') {
        return reply.code(400).send({
          error: 'Bad Request',
          message: error.message
        });
      }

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
   * Remover membro do projeto
   * Acesso: Apenas Admin
   */
  fastify.delete('/:id/members/:userId', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const projectId = parseInt(request.params.id);
      const userId = parseInt(request.params.userId);

      const removed = await ProjectService.removeMember(projectId, userId);

      if (!removed) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Membro não encontrado neste projeto'
        });
      }

      return { 
        message: 'Membro removido do projeto com sucesso'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Atualizar role do membro no projeto
   * Acesso: Apenas Admin
   */
  fastify.patch('/:id/members/:userId', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const projectId = parseInt(request.params.id);
      const userId = parseInt(request.params.userId);
      const data = updateMemberRoleSchema.parse(request.body);

      const updated = await ProjectService.updateMemberRole(projectId, userId, data.role);

      if (!updated) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Membro não encontrado neste projeto'
        });
      }

      return { 
        member: updated,
        message: 'Role do membro atualizada com sucesso'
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
}