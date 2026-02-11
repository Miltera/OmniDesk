import { CompanyService } from '../services/company.service.js';
import { requireRole } from '../middlewares/rbac.js';
import { z } from 'zod';

const createCompanySchema = z.object({
  name: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres'),
  document: z.string().optional(),
  email: z.string().email('Email inválido').optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  postalCode: z.string().optional(),
  isActive: z.boolean().default(true)
});

const updateCompanySchema = z.object({
  name: z.string().min(3).optional(),
  document: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  postalCode: z.string().optional(),
  isActive: z.boolean().optional()
});

export default async function companyRoutes(fastify, options) {
  
  // ========================================
  // ROTAS DE CONSULTA (Admin e Operador)
  // ========================================

  /**
   * Listar todas as empresas
   * Acesso: Admin e Operador
   */
  fastify.get('/', {
    onRequest: [fastify.authenticate, requireRole(['admin', 'operator'])]
  }, async (request, reply) => {
    try {
      const { 
        search, 
        isActive, 
        limit = 50, 
        offset = 0 
      } = request.query;

      const companies = await CompanyService.findAll({
        search,
        isActive: isActive === 'true' ? true : isActive === 'false' ? false : undefined,
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      return {
        companies,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: companies.length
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
   * Buscar empresa por ID
   * Acesso: Admin e Operador
   */
  fastify.get('/:id', {
    onRequest: [fastify.authenticate, requireRole(['admin', 'operator'])]
  }, async (request, reply) => {
    try {
      const companyId = parseInt(request.params.id);

      const company = await CompanyService.findById(companyId);

      if (!company) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Empresa não encontrada'
        });
      }

      return { company };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Buscar empresa por ID com estatísticas
   * Acesso: Admin e Operador
   */
  fastify.get('/:id/stats', {
    onRequest: [fastify.authenticate, requireRole(['admin', 'operator'])]
  }, async (request, reply) => {
    try {
      const companyId = parseInt(request.params.id);

      const company = await CompanyService.findByIdWithStats(companyId);

      if (!company) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Empresa não encontrada'
        });
      }

      return { company };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Listar usuários da empresa
   * Acesso: Admin e Operador
   */
  fastify.get('/:id/users', {
    onRequest: [fastify.authenticate, requireRole(['admin', 'operator'])]
  }, async (request, reply) => {
    try {
      const companyId = parseInt(request.params.id);
      const { limit = 50, offset = 0 } = request.query;

      // Verificar se empresa existe
      const exists = await CompanyService.exists(companyId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Empresa não encontrada'
        });
      }

      const users = await CompanyService.getCompanyUsers(companyId, {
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

  /**
   * Listar empresas deletadas
   * Acesso: Apenas Admin
   */
  fastify.get('/deleted/list', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const { limit = 50, offset = 0 } = request.query;

      const companies = await CompanyService.findDeleted({
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      return {
        companies,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          total: companies.length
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
   * Criar nova empresa
   * Acesso: Apenas Admin
   */
  fastify.post('/', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const data = createCompanySchema.parse(request.body);

      // Validação adicional
      const validation = CompanyService.validateCompanyData(data);
      if (!validation.isValid) {
        return reply.code(400).send({
          error: 'Validation Error',
          message: validation.errors.join(', ')
        });
      }

      const company = await CompanyService.create(data);

      return reply.code(201).send({ 
        company,
        message: 'Empresa criada com sucesso'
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
   * Atualizar empresa
   * Acesso: Apenas Admin
   */
  fastify.patch('/:id', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const companyId = parseInt(request.params.id);
      const data = updateCompanySchema.parse(request.body);

      // Verificar se empresa existe
      const exists = await CompanyService.exists(companyId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Empresa não encontrada'
        });
      }

      // Validação adicional
      const validation = CompanyService.validateCompanyData(data, true);
      if (!validation.isValid) {
        return reply.code(400).send({
          error: 'Validation Error',
          message: validation.errors.join(', ')
        });
      }

      const company = await CompanyService.update(companyId, data);

      return { 
        company,
        message: 'Empresa atualizada com sucesso'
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
   * Deletar empresa (soft delete)
   * Acesso: Apenas Admin
   */
  fastify.delete('/:id', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const companyId = parseInt(request.params.id);

      // Verificar se empresa existe
      const exists = await CompanyService.exists(companyId);
      if (!exists) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Empresa não encontrada'
        });
      }

      const company = await CompanyService.softDelete(companyId);

      return { 
        company,
        message: 'Empresa deletada com sucesso (soft delete)'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Restaurar empresa deletada
   * Acesso: Apenas Admin
   */
  fastify.post('/:id/restore', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const companyId = parseInt(request.params.id);

      const company = await CompanyService.restore(companyId);

      if (!company) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Empresa não encontrada'
        });
      }

      return { 
        company,
        message: 'Empresa restaurada com sucesso'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });

  /**
   * Deletar empresa permanentemente (hard delete)
   * Acesso: Apenas Admin
   * ATENÇÃO: Esta ação é irreversível!
   */
  fastify.delete('/:id/permanent', {
    onRequest: [fastify.authenticate, requireRole(['admin'])]
  }, async (request, reply) => {
    try {
      const companyId = parseInt(request.params.id);
      const { confirm } = request.query;

      // Requer confirmação explícita
      if (confirm !== 'true') {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'Para deletar permanentemente, adicione ?confirm=true à URL'
        });
      }

      const company = await CompanyService.hardDelete(companyId);

      if (!company) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Empresa não encontrada'
        });
      }

      return { 
        message: 'Empresa deletada permanentemente. Esta ação não pode ser desfeita.'
      };
    } catch (error) {
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: error.message
      });
    }
  });
}