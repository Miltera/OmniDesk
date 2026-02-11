import { db } from '../config/database.js';
import { projects, projectMembers, users, companies, tickets } from '../db/schema/index.js';
import { eq, like, or, and, isNull, sql } from 'drizzle-orm';

export class ProjectService {
  /**
   * Criar novo projeto
   */
  static async create(projectData, createdById) {
    const [project] = await db.insert(projects).values({
      ...projectData,
      createdBy: createdById,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }).returning();

    return project;
  }

  /**
   * Buscar projeto por ID (apenas não deletados)
   */
  static async findById(id) {
    const [project] = await db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.id, id),
          isNull(projects.deletedAt)
        )
      )
      .limit(1);

    return project;
  }

  /**
   * Buscar projeto por ID com dados relacionados
   */
  static async findByIdWithDetails(id) {
    const project = await this.findById(id);
    
    if (!project) {
      return null;
    }

    // Buscar empresa
    const [company] = await db
      .select()
      .from(companies)
      .where(eq(companies.id, project.companyId))
      .limit(1);

    // Buscar criador
    const [creator] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role
      })
      .from(users)
      .where(eq(users.id, project.createdBy))
      .limit(1);

    // Buscar membros
    const members = await this.getProjectMembers(id);

    // Buscar estatísticas
    const stats = await this.getProjectStats(id);

    return {
      ...project,
      company,
      creator,
      members,
      stats
    };
  }

  /**
   * Listar todos os projetos (apenas não deletados)
   */
  static async findAll({ search, status, priority, companyId, createdBy, limit = 50, offset = 0 } = {}) {
    let conditions = [isNull(projects.deletedAt)];

    // Filtro de busca
    if (search) {
      conditions.push(
        or(
          like(projects.name, `%${search}%`),
          like(projects.description, `%${search}%`)
        )
      );
    }

    // Filtro por status
    if (status) {
      conditions.push(eq(projects.status, status));
    }

    // Filtro por prioridade
    if (priority) {
      conditions.push(eq(projects.priority, priority));
    }

    // Filtro por empresa
    if (companyId !== undefined) {
      conditions.push(eq(projects.companyId, companyId));
    }

    // Filtro por criador
    if (createdBy !== undefined) {
      conditions.push(eq(projects.createdBy, createdBy));
    }

    const allProjects = await db
      .select()
      .from(projects)
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(projects.createdAt);

    return allProjects;
  }

  /**
   * Atualizar projeto
   */
  static async update(id, projectData) {
    const [updated] = await db
      .update(projects)
      .set({
        ...projectData,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(projects.id, id),
          isNull(projects.deletedAt)
        )
      )
      .returning();

    return updated;
  }

  /**
   * Soft delete - marcar projeto como deletado
   */
  static async softDelete(id) {
    const [deleted] = await db
      .update(projects)
      .set({
        deletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(projects.id, id),
          isNull(projects.deletedAt)
        )
      )
      .returning();

    return deleted;
  }

  /**
   * Restaurar projeto deletado
   */
  static async restore(id) {
    const [restored] = await db
      .update(projects)
      .set({
        deletedAt: null,
        updatedAt: new Date().toISOString()
      })
      .where(eq(projects.id, id))
      .returning();

    return restored;
  }

  /**
   * Hard delete - deletar permanentemente
   */
  static async hardDelete(id) {
    const [deleted] = await db
      .delete(projects)
      .where(eq(projects.id, id))
      .returning();

    return deleted;
  }

  /**
   * Verificar se projeto existe e não está deletado
   */
  static async exists(id) {
    const project = await this.findById(id);
    return !!project;
  }

  /**
   * Obter estatísticas do projeto
   */
  static async getProjectStats(projectId) {
    // Contar tickets
    const ticketCounts = await db
      .select({
        status: tickets.status,
        count: sql`count(*)`
      })
      .from(tickets)
      .where(eq(tickets.projectId, projectId))
      .groupBy(tickets.status);

    // Contar membros
    const membersCount = await db
      .select({ count: sql`count(*)` })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, projectId));

    const stats = {
      totalMembers: Number(membersCount[0]?.count || 0),
      totalTickets: 0,
      openTickets: 0,
      inProgressTickets: 0,
      resolvedTickets: 0,
      closedTickets: 0
    };

    ticketCounts.forEach(item => {
      const count = Number(item.count);
      stats.totalTickets += count;
      
      if (item.status === 'open') stats.openTickets = count;
      if (item.status === 'in_progress') stats.inProgressTickets = count;
      if (item.status === 'resolved') stats.resolvedTickets = count;
      if (item.status === 'closed') stats.closedTickets = count;
    });

    return stats;
  }

  /**
   * Listar membros do projeto
   */
  static async getProjectMembers(projectId) {
    const members = await db
      .select({
        id: projectMembers.id,
        userId: projectMembers.userId,
        projectRole: projectMembers.role,
        joinedAt: projectMembers.joinedAt,
        userName: users.name,
        userEmail: users.email,
        userRole: users.role,
        isActive: users.isActive
      })
      .from(projectMembers)
      .innerJoin(users, eq(users.id, projectMembers.userId))
      .where(eq(projectMembers.projectId, projectId))
      .orderBy(projectMembers.joinedAt);

    return members;
  }

  /**
   * Adicionar membro ao projeto
   */
  static async addMember(projectId, userId, role = 'member') {
    try {
      const [member] = await db.insert(projectMembers).values({
        projectId,
        userId,
        role,
        joinedAt: new Date().toISOString()
      }).returning();

      return member;
    } catch (error) {
      // Se já existe (violação de unique constraint)
      if (error.message.includes('UNIQUE')) {
        throw new Error('Usuário já é membro deste projeto');
      }
      throw error;
    }
  }

  /**
   * Remover membro do projeto
   */
  static async removeMember(projectId, userId) {
    const [removed] = await db
      .delete(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, userId)
        )
      )
      .returning();

    return removed;
  }

  /**
   * Atualizar role do membro no projeto
   */
  static async updateMemberRole(projectId, userId, newRole) {
    const [updated] = await db
      .update(projectMembers)
      .set({ role: newRole })
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, userId)
        )
      )
      .returning();

    return updated;
  }

  /**
   * Verificar se usuário é membro do projeto
   */
  static async isMember(projectId, userId) {
    const [member] = await db
      .select()
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, userId)
        )
      )
      .limit(1);

    return !!member;
  }

  /**
   * Listar projetos deletados
   */
  static async findDeleted({ limit = 50, offset = 0 } = {}) {
    const deletedProjects = await db
      .select()
      .from(projects)
      .where(sql`${projects.deletedAt} IS NOT NULL`)
      .limit(limit)
      .offset(offset)
      .orderBy(projects.deletedAt);

    return deletedProjects;
  }

  /**
   * Listar projetos por empresa
   */
  static async findByCompany(companyId, { limit = 50, offset = 0 } = {}) {
    const companyProjects = await db
      .select()
      .from(projects)
      .where(
        and(
          eq(projects.companyId, companyId),
          isNull(projects.deletedAt)
        )
      )
      .limit(limit)
      .offset(offset)
      .orderBy(projects.createdAt);

    return companyProjects;
  }

  /**
   * Listar projetos onde usuário é membro
   */
  static async findByMember(userId, { limit = 50, offset = 0 } = {}) {
    const userProjects = await db
      .select({
        id: projects.id,
        companyId: projects.companyId,
        name: projects.name,
        description: projects.description,
        status: projects.status,
        priority: projects.priority,
        startDate: projects.startDate,
        endDate: projects.endDate,
        createdBy: projects.createdBy,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
        memberRole: projectMembers.role,
        joinedAt: projectMembers.joinedAt
      })
      .from(projects)
      .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
      .where(
        and(
          eq(projectMembers.userId, userId),
          isNull(projects.deletedAt)
        )
      )
      .limit(limit)
      .offset(offset)
      .orderBy(projects.createdAt);

    return userProjects;
  }

  /**
   * Contar projetos por status
   */
  static async countByStatus(companyId = null) {
    let query = db
      .select({
        status: projects.status,
        count: sql`count(*)`
      })
      .from(projects)
      .where(isNull(projects.deletedAt))
      .groupBy(projects.status);

    if (companyId) {
      query = query.where(
        and(
          eq(projects.companyId, companyId),
          isNull(projects.deletedAt)
        )
      );
    }

    const result = await query;

    return result.reduce((acc, item) => {
      acc[item.status] = Number(item.count);
      return acc;
    }, {
      planning: 0,
      in_progress: 0,
      on_hold: 0,
      completed: 0,
      cancelled: 0
    });
  }

  /**
   * Validar dados do projeto
   */
  static validateProjectData(data, isUpdate = false) {
    const errors = [];

    if (!isUpdate) {
      if (!data.name) errors.push('Nome do projeto é obrigatório');
      if (!data.companyId) errors.push('Empresa é obrigatória');
    }

    if (data.name && data.name.length < 3) {
      errors.push('Nome do projeto deve ter pelo menos 3 caracteres');
    }

    if (data.status && !['planning', 'in_progress', 'on_hold', 'completed', 'cancelled'].includes(data.status)) {
      errors.push('Status inválido');
    }

    if (data.priority && !['low', 'medium', 'high', 'urgent'].includes(data.priority)) {
      errors.push('Prioridade inválida');
    }

    if (data.startDate && data.endDate) {
      const start = new Date(data.startDate);
      const end = new Date(data.endDate);
      
      if (end < start) {
        errors.push('Data de término não pode ser anterior à data de início');
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Listar tickets do projeto
   */
  static async getProjectTickets(projectId, { limit = 50, offset = 0 } = {}) {
    const projectTickets = await db
      .select()
      .from(tickets)
      .where(eq(tickets.projectId, projectId))
      .limit(limit)
      .offset(offset)
      .orderBy(tickets.createdAt);

    return projectTickets;
  }

  /**
   * Buscar projetos com filtros avançados e incluir dados relacionados
   */
  static async findAllWithDetails({ search, status, priority, companyId, limit = 50, offset = 0 } = {}) {
    const projectsList = await this.findAll({
      search,
      status,
      priority,
      companyId,
      limit,
      offset
    });

    // Enriquecer com dados básicos
    const enriched = await Promise.all(
      projectsList.map(async (project) => {
        const [company] = await db
          .select({ id: companies.id, name: companies.name })
          .from(companies)
          .where(eq(companies.id, project.companyId))
          .limit(1);

        const [creator] = await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(eq(users.id, project.createdBy))
          .limit(1);

        const stats = await this.getProjectStats(project.id);

        return {
          ...project,
          company,
          creator,
          stats
        };
      })
    );

    return enriched;
  }
}