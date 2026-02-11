import { db } from '../config/database.js';
import { companies, users, projects, tickets } from '../db/schema/index.js';
import { eq, like, or, and, isNull, sql } from 'drizzle-orm';

export class CompanyService {
  /**
   * Criar nova empresa
   */
  static async create(companyData) {
    const [company] = await db.insert(companies).values({
      ...companyData,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }).returning();

    return company;
  }

  /**
   * Buscar empresa por ID (apenas não deletadas)
   */
  static async findById(id) {
    const [company] = await db
      .select()
      .from(companies)
      .where(
        and(
          eq(companies.id, id),
          isNull(companies.deletedAt)
        )
      )
      .limit(1);

    return company;
  }

  /**
   * Buscar empresa por ID com estatísticas
   */
  static async findByIdWithStats(id) {
    const company = await this.findById(id);
    
    if (!company) {
      return null;
    }

    // Buscar estatísticas da empresa
    const stats = await this.getCompanyStats(id);

    return {
      ...company,
      stats
    };
  }

  /**
   * Listar todas as empresas (apenas não deletadas)
   */
  static async findAll({ search, isActive, limit = 50, offset = 0 } = {}) {
    let conditions = [isNull(companies.deletedAt)];

    // Filtro de busca
    if (search) {
      conditions.push(
        or(
          like(companies.name, `%${search}%`),
          like(companies.email, `%${search}%`),
          like(companies.document, `%${search}%`)
        )
      );
    }

    // Filtro de status
    if (isActive !== undefined) {
      conditions.push(eq(companies.isActive, isActive));
    }

    const allCompanies = await db
      .select()
      .from(companies)
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(companies.name);

    return allCompanies;
  }

  /**
   * Atualizar empresa
   */
  static async update(id, companyData) {
    const [updated] = await db
      .update(companies)
      .set({
        ...companyData,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(companies.id, id),
          isNull(companies.deletedAt)
        )
      )
      .returning();

    return updated;
  }

  /**
   * Soft delete - marcar empresa como deletada
   */
  static async softDelete(id) {
    const [deleted] = await db
      .update(companies)
      .set({
        deletedAt: new Date().toISOString(),
        isActive: false,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(companies.id, id),
          isNull(companies.deletedAt)
        )
      )
      .returning();

    return deleted;
  }

  /**
   * Restaurar empresa deletada
   */
  static async restore(id) {
    const [restored] = await db
      .update(companies)
      .set({
        deletedAt: null,
        isActive: true,
        updatedAt: new Date().toISOString()
      })
      .where(eq(companies.id, id))
      .returning();

    return restored;
  }

  /**
   * Hard delete - deletar permanentemente (use com cuidado!)
   */
  static async hardDelete(id) {
    const [deleted] = await db
      .delete(companies)
      .where(eq(companies.id, id))
      .returning();

    return deleted;
  }

  /**
   * Verificar se empresa existe e não está deletada
   */
  static async exists(id) {
    const company = await this.findById(id);
    return !!company;
  }

  /**
   * Obter estatísticas da empresa
   */
  static async getCompanyStats(companyId) {
    // Contar usuários
    const usersCount = await db
      .select({ count: sql`count(*)` })
      .from(users)
      .where(
        and(
          eq(users.companyId, companyId),
          eq(users.isActive, true)
        )
      );

    // Contar projetos
    const projectsCount = await db
      .select({ count: sql`count(*)` })
      .from(projects)
      .where(eq(projects.companyId, companyId));

    // Contar tickets
    const ticketsCount = await db
      .select({ count: sql`count(*)` })
      .from(tickets)
      .where(eq(tickets.companyId, companyId));

    // Contar tickets abertos
    const openTicketsCount = await db
      .select({ count: sql`count(*)` })
      .from(tickets)
      .where(
        and(
          eq(tickets.companyId, companyId),
          eq(tickets.status, 'open')
        )
      );

    return {
      totalUsers: Number(usersCount[0]?.count || 0),
      totalProjects: Number(projectsCount[0]?.count || 0),
      totalTickets: Number(ticketsCount[0]?.count || 0),
      openTickets: Number(openTicketsCount[0]?.count || 0)
    };
  }

  /**
   * Listar usuários da empresa
   */
  static async getCompanyUsers(companyId, { limit = 50, offset = 0 } = {}) {
    const companyUsers = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt
      })
      .from(users)
      .where(eq(users.companyId, companyId))
      .limit(limit)
      .offset(offset)
      .orderBy(users.name);

    return companyUsers;
  }

  /**
   * Validar dados da empresa
   */
  static validateCompanyData(data, isUpdate = false) {
    const errors = [];

    if (!isUpdate && !data.name) {
      errors.push('Nome da empresa é obrigatório');
    }

    if (data.name && data.name.length < 3) {
      errors.push('Nome da empresa deve ter pelo menos 3 caracteres');
    }

    if (data.email && !this.isValidEmail(data.email)) {
      errors.push('Email inválido');
    }

    if (data.document && !this.isValidDocument(data.document)) {
      errors.push('Documento (CNPJ/CPF) inválido');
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
   * Validar documento (CNPJ/CPF brasileiro - formato básico)
   */
  static isValidDocument(document) {
    // Remove caracteres não numéricos
    const cleanDoc = document.replace(/[^\d]/g, '');
    
    // Verifica se tem 11 (CPF) ou 14 (CNPJ) dígitos
    return cleanDoc.length === 11 || cleanDoc.length === 14;
  }

  /**
   * Buscar empresas deletadas (apenas para admin)
   */
  static async findDeleted({ limit = 50, offset = 0 } = {}) {
    const deletedCompanies = await db
      .select()
      .from(companies)
      .where(sql`${companies.deletedAt} IS NOT NULL`)
      .limit(limit)
      .offset(offset)
      .orderBy(companies.deletedAt);

    return deletedCompanies;
  }
}