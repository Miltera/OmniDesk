import { db } from '../config/database.js';
import { slas, slaMetrics, tickets } from '../db/schema/index.js';
import { eq, and } from 'drizzle-orm';

export class SLAService {
  /**
   * Adiciona minutos a uma data
   */
  static addMinutes(date, minutes) {
    return new Date(date.getTime() + minutes * 60000).toISOString();
  }

  /**
   * Calcula diferença em minutos entre duas datas
   */
  static diffInMinutes(date1, date2) {
    return Math.floor((new Date(date1) - new Date(date2)) / 60000);
  }

  /**
   * Busca SLA aplicável para um ticket
   */
  static async findApplicableSLA(companyId, priority, category) {
    const [sla] = await db
      .select()
      .from(slas)
      .where(
        and(
          eq(slas.companyId, companyId),
          eq(slas.ticketPriority, priority),
          eq(slas.ticketCategory, category),
          eq(slas.isActive, true)
        )
      )
      .limit(1);

    return sla;
  }

  /**
   * Cria métrica de SLA para um ticket
   */
  static async createSLAMetric(ticket) {
    const sla = await this.findApplicableSLA(
      ticket.companyId,
      ticket.priority,
      ticket.category
    );

    if (!sla) {
      console.log(`No SLA found for ticket ${ticket.id}`);
      return null;
    }

    const now = new Date();
    const responseDeadline = this.addMinutes(now, sla.responseTimeMinutes);
    const resolutionDeadline = this.addMinutes(now, sla.resolutionTimeMinutes);

    const [metric] = await db.insert(slaMetrics).values({
      ticketId: ticket.id,
      slaId: sla.id,
      responseDeadline,
      resolutionDeadline
    }).returning();

    return metric;
  }

  /**
   * Registra primeira resposta ao ticket
   */
  static async recordFirstResponse(ticketId) {
    const [metric] = await db
      .select()
      .from(slaMetrics)
      .where(eq(slaMetrics.ticketId, ticketId))
      .limit(1);

    if (!metric || metric.firstResponseAt) {
      return null;
    }

    const now = new Date();
    const responseDeadline = new Date(metric.responseDeadline);
    const metSLA = now <= responseDeadline;
    const breachMinutes = metSLA ? 0 : this.diffInMinutes(now, responseDeadline);

    const [updated] = await db
      .update(slaMetrics)
      .set({
        firstResponseAt: now.toISOString(),
        responseSlaMet: metSLA,
        responseBreachMinutes: breachMinutes,
        updatedAt: now.toISOString()
      })
      .where(eq(slaMetrics.id, metric.id))
      .returning();

    return {
      metric: updated,
      breached: !metSLA,
      breachMinutes
    };
  }

  /**
   * Registra resolução do ticket
   */
  static async recordResolution(ticketId) {
    const [metric] = await db
      .select()
      .from(slaMetrics)
      .where(eq(slaMetrics.ticketId, ticketId))
      .limit(1);

    if (!metric || metric.resolvedAt) {
      return null;
    }

    const now = new Date();
    const resolutionDeadline = new Date(metric.resolutionDeadline);
    const metSLA = now <= resolutionDeadline;
    const breachMinutes = metSLA ? 0 : this.diffInMinutes(now, resolutionDeadline);

    const [updated] = await db
      .update(slaMetrics)
      .set({
        resolvedAt: now.toISOString(),
        resolutionSlaMet: metSLA,
        resolutionBreachMinutes: breachMinutes,
        updatedAt: now.toISOString()
      })
      .where(eq(slaMetrics.id, metric.id))
      .returning();

    return {
      metric: updated,
      breached: !metSLA,
      breachMinutes
    };
  }

  /**
   * Busca tickets próximos de violar SLA
   */
  static async getTicketsNearSLABreach(minutesThreshold = 30) {
    const now = new Date();
    const warningTime = this.addMinutes(now, minutesThreshold);

    const metrics = await db
      .select()
      .from(slaMetrics)
      .innerJoin(tickets, eq(tickets.id, slaMetrics.ticketId))
      .where(
        and(
          eq(slaMetrics.firstResponseAt, null),
          // SQLite doesn't support direct date comparison, so we use text comparison
        )
      );

    return metrics.filter(m => {
      const deadline = new Date(m.sla_metrics.responseDeadline);
      return deadline > now && deadline <= new Date(warningTime);
    });
  }
}