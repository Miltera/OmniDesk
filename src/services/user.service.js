import { db } from '../config/database.js';
import { users, companies, tickets, projects } from '../db/schema/index.js';
import { eq, like, or, and, isNull, sql } from 'drizzle-orm';
import bcrypt from 'bcrypt';

export class UserService {
  /**
   * Criar novo usuário
   */
  static async create(userData) {
    // Hash da senha
    const passwordHash = await bcrypt.hash(userData.password, 10);

    const [user] = await db.insert(users).values({
      name: userData.name,
      email: userData.email,
      passwordHash,
      role: userData.role,
      companyId: userData.companyId || null,
      avatarUrl: userData.avatarUrl || null,
      isActive: userData.isActive !== undefined ? userData.isActive : true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }).returning();

    return this.sanitizeUser(user);
  }

  /**
   * Buscar usuário por ID (apenas não deletados)
   */
  static async findById(id) {
    const [user] = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.id, id),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    return user ? this.sanitizeUser(user) : null;
  }

  /**
   * Buscar usuário por ID com dados da empresa
   */
  static async findByIdWithCompany(id) {
    const user = await this.findById(id);
    
    if (!user) {
      return null;
    }

    if (user.companyId) {
      const [company] = await db
        .select()
        .from(companies)
        .where(eq(companies.id, user.companyId))
        .limit(1);

      return {
        ...user,
        company
      };
    }

    return user;
  }

  /**
   * Buscar usuário por email (incluindo deletados)
   */
  static async findByEmail(email) {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return user;
  }

  /**
   * Listar todos os usuários (apenas não deletados)
   */
  static async findAll({ search, role, companyId, isActive, limit = 50, offset = 0 } = {}) {
    let conditions = [isNull(users.deletedAt)];

    // Filtro de busca
    if (search) {
      conditions.push(
        or(
          like(users.name, `%${search}%`),
          like(users.email, `%${search}%`)
        )
      );
    }

    // Filtro por role
    if (role) {
      conditions.push(eq(users.role, role));
    }

    // Filtro por empresa
    if (companyId !== undefined) {
      if (companyId === null) {
        conditions.push(isNull(users.companyId));
      } else {
        conditions.push(eq(users.companyId, companyId));
      }
    }

    // Filtro de status
    if (isActive !== undefined) {
      conditions.push(eq(users.isActive, isActive));
    }

    const allUsers = await db
      .select()
      .from(users)
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(users.name);

    return allUsers.map(user => this.sanitizeUser(user));
  }

  /**
   * Atualizar usuário
   */
  static async update(id, userData) {
    const updateData = {
      ...userData,
      updatedAt: new Date().toISOString()
    };

    // Se estiver atualizando a senha, fazer hash
    if (userData.password) {
      updateData.passwordHash = await bcrypt.hash(userData.password, 10);
      delete updateData.password;
    }

    const [updated] = await db
      .update(users)
      .set(updateData)
      .where(
        and(
          eq(users.id, id),
          isNull(users.deletedAt)
        )
      )
      .returning();

    return updated ? this.sanitizeUser(updated) : null;
  }

  /**
   * Soft delete - marcar usuário como deletado
   */
  static async softDelete(id) {
    const [deleted] = await db
      .update(users)
      .set({
        deletedAt: new Date().toISOString(),
        isActive: false,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(users.id, id),
          isNull(users.deletedAt)
        )
      )
      .returning();

    return deleted ? this.sanitizeUser(deleted) : null;
  }

  /**
   * Restaurar usuário deletado
   */
  static async restore(id) {
    const [restored] = await db
      .update(users)
      .set({
        deletedAt: null,
        isActive: true,
        updatedAt: new Date().toISOString()
      })
      .where(eq(users.id, id))
      .returning();

    return restored ? this.sanitizeUser(restored) : null;
  }

  /**
   * Hard delete - deletar permanentemente
   */
  static async hardDelete(id) {
    const [deleted] = await db
      .delete(users)
      .where(eq(users.id, id))
      .returning();

    return deleted ? this.sanitizeUser(deleted) : null;
  }

  /**
   * Verificar se usuário existe e não está deletado
   */
  static async exists(id) {
    const user = await this.findById(id);
    return !!user;
  }

  /**
   * Verificar se email já está em uso
   */
  static async emailExists(email, excludeUserId = null) {
    let query = db
      .select()
      .from(users)
      .where(
        and(
          eq(users.email, email),
          isNull(users.deletedAt)
        )
      );

    const result = await query;

    if (excludeUserId) {
      return result.some(user => user.id !== excludeUserId);
    }

    return result.length > 0;
  }

  /**
   * Obter estatísticas do usuário
   */
  static async getUserStats(userId) {
    // Contar tickets criados
    const ticketsCreated = await db
      .select({ count: sql`count(*)` })
      .from(tickets)
      .where(eq(tickets.createdBy, userId));

    // Contar tickets atribuídos
    const ticketsAssigned = await db
      .select({ count: sql`count(*)` })
      .from(tickets)
      .where(eq(tickets.assignedTo, userId));

    // Contar projetos criados
    const projectsCreated = await db
      .select({ count: sql`count(*)` })
      .from(projects)
      .where(eq(projects.createdBy, userId));

    return {
      ticketsCreated: Number(ticketsCreated[0]?.count || 0),
      ticketsAssigned: Number(ticketsAssigned[0]?.count || 0),
      projectsCreated: Number(projectsCreated[0]?.count || 0)
    };
  }

  /**
   * Listar usuários deletados
   */
  static async findDeleted({ limit = 50, offset = 0 } = {}) {
    const deletedUsers = await db
      .select()
      .from(users)
      .where(sql`${users.deletedAt} IS NOT NULL`)
      .limit(limit)
      .offset(offset)
      .orderBy(users.deletedAt);

    return deletedUsers.map(user => this.sanitizeUser(user));
  }

  /**
   * Alterar senha do usuário
   */
  static async changePassword(userId, currentPassword, newPassword) {
    // Buscar usuário com senha (sem sanitize)
    const [user] = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.id, userId),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    if (!user) {
      throw new Error('Usuário não encontrado');
    }

    // Verificar senha atual
    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new Error('Senha atual incorreta');
    }

    // Atualizar senha
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await db
      .update(users)
      .set({
        passwordHash,
        updatedAt: new Date().toISOString()
      })
      .where(eq(users.id, userId));

    return true;
  }

  /**
   * Ativar/Desativar usuário
   */
  static async toggleActive(id) {
    const user = await this.findById(id);
    if (!user) {
      return null;
    }

    const [updated] = await db
      .update(users)
      .set({
        isActive: !user.isActive,
        updatedAt: new Date().toISOString()
      })
      .where(eq(users.id, id))
      .returning();

    return this.sanitizeUser(updated);
  }

  /**
   * Validar dados do usuário
   */
  static validateUserData(data, isUpdate = false) {
    const errors = [];

    if (!isUpdate) {
      if (!data.name) errors.push('Nome é obrigatório');
      if (!data.email) errors.push('Email é obrigatório');
      if (!data.password) errors.push('Senha é obrigatória');
      if (!data.role) errors.push('Role é obrigatória');
    }

    if (data.name && data.name.length < 3) {
      errors.push('Nome deve ter pelo menos 3 caracteres');
    }

    if (data.email && !this.isValidEmail(data.email)) {
      errors.push('Email inválido');
    }

    if (data.password && data.password.length < 6) {
      errors.push('Senha deve ter pelo menos 6 caracteres');
    }

    if (data.role && !['admin', 'client', 'operator'].includes(data.role)) {
      errors.push('Role inválida. Use: admin, client ou operator');
    }

    // Cliente e operador devem ter companyId
    if (!isUpdate && (data.role === 'client' || data.role === 'operator')) {
      if (!data.companyId) {
        errors.push('Clientes e operadores devem ter uma empresa (companyId)');
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Validar email
   */
  static isValidEmail(email) {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
  }

  /**
   * Remover dados sensíveis do usuário
   */
  static sanitizeUser(user) {
    if (!user) return null;
    
    const { passwordHash, ...sanitized } = user;
    return sanitized;
  }

  /**
   * Buscar usuários por empresa com estatísticas
   */
  static async findByCompanyWithStats(companyId) {
    const companyUsers = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.companyId, companyId),
          isNull(users.deletedAt)
        )
      )
      .orderBy(users.name);

    const usersWithStats = await Promise.all(
      companyUsers.map(async (user) => {
        const stats = await this.getUserStats(user.id);
        return {
          ...this.sanitizeUser(user),
          stats
        };
      })
    );

    return usersWithStats;
  }

  /**
   * Contar usuários por role
   */
  static async countByRole() {
    const allUsers = await db
      .select({
        role: users.role,
        count: sql`count(*)`
      })
      .from(users)
      .where(isNull(users.deletedAt))
      .groupBy(users.role);

    return allUsers.reduce((acc, item) => {
      acc[item.role] = Number(item.count);
      return acc;
    }, { admin: 0, client: 0, operator: 0 });
  }
}