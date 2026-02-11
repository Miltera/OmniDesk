import { db } from '../config/database.js';
import { tickets, ticketMessages, ticketHistory, users } from '../db/schema/index.js';
import { eq, and, or, desc } from 'drizzle-orm';
import { z } from 'zod';
import { SLAService } from '../services/sla.service.js';
import { NotificationService } from '../services/notification.service.js';

const createTicketSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(10),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  category: z.enum(['bug', 'feature', 'support', 'question']).default('support'),
  projectId: z.number().optional()
});

const updateTicketSchema = z.object({
  title: z.string().min(3).optional(),
  description: z.string().min(10).optional(),
  status: z.enum(['open', 'in_progress', 'waiting_client', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  category: z.enum(['bug', 'feature', 'support', 'question']).optional(),
  assignedTo: z.number().optional()
});

const createMessageSchema = z.object({
  message: z.string().min(1),
  isInternal: z.boolean().default(false)
});

export default async function ticketRoutes(fastify, options) {
  // Listar tickets
  fastify.get('/', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    const user = request.currentUser;
    let query = db.select().from(tickets);

    // Filtrar por empresa se não for admin
    if (user.role !== 'admin') {
      query = query.where(eq(tickets.companyId, user.companyId));
    }

    // Cliente só vê tickets que criou
    if (user.role === 'client') {
      query = query.where(eq(tickets.createdBy, user.id));
    }

    const allTickets = await query.orderBy(desc(tickets.createdAt));

    return { tickets: allTickets };
  });

  // Buscar ticket por ID
  fastify.get('/:id', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    const user = request.currentUser;
    const ticketId = parseInt(request.params.id);

    const [ticket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, ticketId))
      .limit(1);

    if (!ticket) {
      return reply.code(404).send({
        error: 'Not Found',
        message: 'Ticket not found'
      });
    }

    // Verificar acesso
    if (user.role !== 'admin' && ticket.companyId !== user.companyId) {
      return reply.code(403).send({
        error: 'Forbidden',
        message: 'Access denied'
      });
    }

    if (user.role === 'client' && ticket.createdBy !== user.id) {
      return reply.code(403).send({
        error: 'Forbidden',
        message: 'You can only access your own tickets'
      });
    }

    return { ticket };
  });

  // Criar ticket
  fastify.post('/', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const user = request.currentUser;
      const data = createTicketSchema.parse(request.body);

      const [ticket] = await db.insert(tickets).values({
        ...data,
        companyId: user.companyId,
        createdBy: user.id,
        status: 'open'
      }).returning();

      // Criar métrica de SLA
      await SLAService.createSLAMetric(ticket);

      // Notificar operadores
      const operators = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.role, 'operator'),
            eq(users.isActive, true)
          )
        );

      await NotificationService.notifyTicketCreated(ticket, operators);

      return reply.code(201).send({ ticket });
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

  // Atualizar ticket
  fastify.patch('/:id', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const user = request.currentUser;
      const ticketId = parseInt(request.params.id);
      const data = updateTicketSchema.parse(request.body);

      const [existingTicket] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, ticketId))
        .limit(1);

      if (!existingTicket) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Ticket not found'
        });
      }

      // Verificar acesso
      if (user.role === 'client') {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Clients cannot update tickets'
        });
      }

      if (user.role !== 'admin' && existingTicket.companyId !== user.companyId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Access denied'
        });
      }

      // Registrar mudanças no histórico
      for (const [field, newValue] of Object.entries(data)) {
        const oldValue = existingTicket[field];
        if (oldValue !== newValue) {
          await db.insert(ticketHistory).values({
            ticketId,
            userId: user.id,
            fieldChanged: field,
            oldValue: String(oldValue),
            newValue: String(newValue)
          });
        }
      }

      // Atualizar ticket
      const updates = { ...data, updatedAt: new Date().toISOString() };
      
      // Se foi resolvido, registrar no SLA
      if (data.status === 'resolved' && existingTicket.status !== 'resolved') {
        updates.resolvedAt = new Date().toISOString();
        const slaResult = await SLAService.recordResolution(ticketId);
        
        if (slaResult?.breached) {
          const admins = await db
            .select()
            .from(users)
            .where(eq(users.role, 'admin'));
          
          await NotificationService.notifySLABreach(
            existingTicket,
            slaResult.breachMinutes,
            admins.map(a => a.id)
          );
        }
      }

      if (data.status === 'closed') {
        updates.closedAt = new Date().toISOString();
      }

      const [updated] = await db
        .update(tickets)
        .set(updates)
        .where(eq(tickets.id, ticketId))
        .returning();

      // Notificar se foi atribuído
      if (data.assignedTo && data.assignedTo !== existingTicket.assignedTo) {
        const [assignedUser] = await db
          .select()
          .from(users)
          .where(eq(users.id, data.assignedTo))
          .limit(1);
        
        if (assignedUser) {
          await NotificationService.notifyTicketAssigned(updated, assignedUser);
        }
      }

      return { ticket: updated };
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

  // Adicionar mensagem ao ticket
  fastify.post('/:id/messages', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    try {
      const user = request.currentUser;
      const ticketId = parseInt(request.params.id);
      const data = createMessageSchema.parse(request.body);

      const [ticket] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, ticketId))
        .limit(1);

      if (!ticket) {
        return reply.code(404).send({
          error: 'Not Found',
          message: 'Ticket not found'
        });
      }

      // Verificar acesso
      if (user.role !== 'admin' && ticket.companyId !== user.companyId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Access denied'
        });
      }

      // Clientes não podem criar mensagens internas
      if (user.role === 'client' && data.isInternal) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Clients cannot create internal messages'
        });
      }

      const [message] = await db.insert(ticketMessages).values({
        ticketId,
        userId: user.id,
        message: data.message,
        isInternal: data.isInternal
      }).returning();

      // Registrar primeira resposta no SLA (se for de um operador/admin)
      if (user.role !== 'client') {
        const slaResult = await SLAService.recordFirstResponse(ticketId);
        
        if (slaResult?.breached) {
          const admins = await db
            .select()
            .from(users)
            .where(eq(users.role, 'admin'));
          
          await NotificationService.notifySLABreach(
            ticket,
            slaResult.breachMinutes,
            admins.map(a => a.id)
          );
        }
      }

      // Buscar participantes e notificar
      const messages = await db
        .select()
        .from(ticketMessages)
        .where(eq(ticketMessages.ticketId, ticketId));

      const participantIds = [...new Set(messages.map(m => m.userId))];
      const participants = await db
        .select()
        .from(users)
        .where(
          or(...participantIds.map(id => eq(users.id, id)))
        );

      await NotificationService.notifyTicketMessage(message, ticket, participants);

      return reply.code(201).send({ message });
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

  // Listar mensagens de um ticket
  fastify.get('/:id/messages', {
    onRequest: [fastify.authenticate]
  }, async (request, reply) => {
    const user = request.currentUser;
    const ticketId = parseInt(request.params.id);

    const [ticket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, ticketId))
      .limit(1);

    if (!ticket) {
      return reply.code(404).send({
        error: 'Not Found',
        message: 'Ticket not found'
      });
    }

    // Verificar acesso
    if (user.role !== 'admin' && ticket.companyId !== user.companyId) {
      return reply.code(403).send({
        error: 'Forbidden',
        message: 'Access denied'
      });
    }

    let messages = await db
      .select()
      .from(ticketMessages)
      .where(eq(ticketMessages.ticketId, ticketId))
      .orderBy(ticketMessages.createdAt);

    // Clientes não veem mensagens internas
    if (user.role === 'client') {
      messages = messages.filter(m => !m.isInternal);
    }

    return { messages };
  });
}