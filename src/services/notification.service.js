import { db } from '../config/database.js';
import { notifications, notificationPreferences, users } from '../db/schema/index.js';
import { eq, and } from 'drizzle-orm';

export class NotificationService {
  /**
   * Cria uma notificação para um usuário
   */
  static async create(notificationData) {
    const [notification] = await db.insert(notifications).values({
      ...notificationData,
      createdAt: new Date().toISOString()
    }).returning();

    return notification;
  }

  /**
   * Cria notificações para múltiplos usuários
   */
  static async createForMultipleUsers(userIds, notificationData) {
    const notificationsToCreate = userIds.map(userId => ({
      ...notificationData,
      userId,
      createdAt: new Date().toISOString()
    }));

    return db.insert(notifications).values(notificationsToCreate).returning();
  }

  /**
   * Marca notificação como lida
   */
  static async markAsRead(notificationId, userId) {
    const [updated] = await db
      .update(notifications)
      .set({
        isRead: true,
        readAt: new Date().toISOString()
      })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.userId, userId)
        )
      )
      .returning();

    return updated;
  }

  /**
   * Marca todas as notificações do usuário como lidas
   */
  static async markAllAsRead(userId) {
    return db
      .update(notifications)
      .set({
        isRead: true,
        readAt: new Date().toISOString()
      })
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.isRead, false)
        )
      );
  }

  /**
   * Busca notificações do usuário
   */
  static async getUserNotifications(userId, { limit = 50, onlyUnread = false } = {}) {
    let query = db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(notifications.createdAt)
      .limit(limit);

    if (onlyUnread) {
      query = query.where(eq(notifications.isRead, false));
    }

    return query;
  }

  /**
   * Notifica sobre criação de ticket
   */
  static async notifyTicketCreated(ticket, operators) {
    const operatorIds = operators.map(op => op.id);
    
    return this.createForMultipleUsers(operatorIds, {
      type: 'ticket_created',
      title: 'Novo Ticket Criado',
      message: `${ticket.title}`,
      relatedEntityType: 'ticket',
      relatedEntityId: ticket.id,
      actionUrl: `/tickets/${ticket.id}`,
      priority: ticket.priority === 'urgent' ? 'high' : 'normal'
    });
  }

  /**
   * Notifica atribuição de ticket
   */
  static async notifyTicketAssigned(ticket, assignedUser) {
    return this.create({
      userId: assignedUser.id,
      type: 'ticket_assigned',
      title: 'Ticket Atribuído a Você',
      message: `Ticket #${ticket.id}: ${ticket.title}`,
      relatedEntityType: 'ticket',
      relatedEntityId: ticket.id,
      actionUrl: `/tickets/${ticket.id}`,
      priority: 'normal'
    });
  }

  /**
   * Notifica nova mensagem em ticket
   */
  static async notifyTicketMessage(message, ticket, participants) {
    const participantIds = participants
      .filter(p => p.id !== message.userId)
      .map(p => p.id);

    return this.createForMultipleUsers(participantIds, {
      type: 'ticket_message',
      title: 'Nova Mensagem no Ticket',
      message: `Ticket #${ticket.id}: Nova mensagem`,
      relatedEntityType: 'ticket',
      relatedEntityId: ticket.id,
      actionUrl: `/tickets/${ticket.id}#message-${message.id}`,
      priority: 'normal'
    });
  }

  /**
   * Notifica aviso de SLA
   */
  static async notifySLAWarning(ticket, minutesRemaining, userIds) {
    return this.createForMultipleUsers(userIds, {
      type: 'sla_warning',
      title: 'SLA Próximo do Vencimento',
      message: `Ticket #${ticket.id} vence em ${minutesRemaining} minutos`,
      relatedEntityType: 'ticket',
      relatedEntityId: ticket.id,
      actionUrl: `/tickets/${ticket.id}`,
      priority: 'high'
    });
  }

  /**
   * Notifica violação de SLA
   */
  static async notifySLABreach(ticket, breachMinutes, userIds) {
    return this.createForMultipleUsers(userIds, {
      type: 'sla_breach',
      title: 'SLA Violado',
      message: `Ticket #${ticket.id} ultrapassou o SLA em ${breachMinutes} minutos`,
      relatedEntityType: 'ticket',
      relatedEntityId: ticket.id,
      actionUrl: `/tickets/${ticket.id}`,
      priority: 'high'
    });
  }

  /**
   * Busca ou cria preferências de notificação
   */
  static async getOrCreatePreferences(userId) {
    const prefs = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId));

    if (prefs.length === 0) {
      // Criar preferências padrão para todos os tipos
      const types = [
        'ticket_created', 'ticket_assigned', 'ticket_updated', 'ticket_message',
        'sla_warning', 'sla_breach', 'project_updated', 'mention', 'system'
      ];

      const defaultPrefs = types.map(type => ({
        userId,
        notificationType: type,
        channelEmail: true,
        channelPush: true,
        channelInApp: true
      }));

      return db.insert(notificationPreferences).values(defaultPrefs).returning();
    }

    return prefs;
  }
}