import { NotificationService } from '../services/notification.service.js';

export default async function notificationRoutes(fastify, options) {
  // Listar notificações do usuário
  fastify.get('/', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    const user = request.currentUser;
    const { limit = 50, onlyUnread = false } = request.query;

    const notifications = await NotificationService.getUserNotifications(user.id, {
      limit: parseInt(limit),
      onlyUnread: onlyUnread === 'true'
    });

    return { notifications };
  });

  // Marcar notificação como lida
  fastify.patch('/:id/read', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    const user = request.currentUser;
    const notificationId = parseInt(request.params.id);

    const notification = await NotificationService.markAsRead(notificationId, user.id);

    if (!notification) {
      return reply.code(404).send({
        error: 'Not Found',
        message: 'Notification not found'
      });
    }

    return { notification };
  });

  // Marcar todas como lidas
  fastify.post('/read-all', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    const user = request.currentUser;

    await NotificationService.markAllAsRead(user.id);

    return { message: 'All notifications marked as read' };
  });

  // Buscar preferências
  fastify.get('/preferences', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    const user = request.currentUser;

    const preferences = await NotificationService.getOrCreatePreferences(user.id);

    return { preferences };
  });
}