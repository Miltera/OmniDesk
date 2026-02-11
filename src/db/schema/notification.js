import { sqliteTable, text, integer, unique } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { users } from './user.js';

export const notifications = sqliteTable('notifications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type', { 
    enum: [
      'ticket_created', 'ticket_assigned', 'ticket_updated', 'ticket_message',
      'sla_warning', 'sla_breach', 'project_updated', 'mention', 'system'
    ] 
  }).notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  relatedEntityType: text('related_entity_type', { 
    enum: ['ticket', 'project', 'user', 'company', 'sla'] 
  }),
  relatedEntityId: integer('related_entity_id'),
  actionUrl: text('action_url'),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  readAt: text('read_at'),
  priority: text('priority', { enum: ['low', 'normal', 'high'] }).notNull().default('normal'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  expiresAt: text('expires_at')
});

export const notificationPreferences = sqliteTable('notification_preferences', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  notificationType: text('notification_type', { 
    enum: [
      'ticket_created', 'ticket_assigned', 'ticket_updated', 'ticket_message',
      'sla_warning', 'sla_breach', 'project_updated', 'mention', 'system'
    ] 
  }).notNull(),
  channelEmail: integer('channel_email', { mode: 'boolean' }).notNull().default(true),
  channelPush: integer('channel_push', { mode: 'boolean' }).notNull().default(true),
  channelInApp: integer('channel_in_app', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`)
}, (table) => ({
  unq: unique().on(table.userId, table.notificationType)
}));