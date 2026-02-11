import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { companies } from './company.js';
import { tickets } from './ticket.js';

export const slas = sqliteTable('slas', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  ticketPriority: text('ticket_priority', { 
    enum: ['low', 'medium', 'high', 'urgent'] 
  }).notNull(),
  ticketCategory: text('ticket_category', { 
    enum: ['bug', 'feature', 'support', 'question'] 
  }).notNull(),
  responseTimeMinutes: integer('response_time_minutes').notNull(),
  resolutionTimeMinutes: integer('resolution_time_minutes').notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`)
});

export const slaMetrics = sqliteTable('sla_metrics', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ticketId: integer('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
  slaId: integer('sla_id').notNull().references(() => slas.id),
  responseDeadline: text('response_deadline').notNull(),
  resolutionDeadline: text('resolution_deadline').notNull(),
  firstResponseAt: text('first_response_at'),
  resolvedAt: text('resolved_at'),
  responseSlaMet: integer('response_sla_met', { mode: 'boolean' }),
  resolutionSlaMet: integer('resolution_sla_met', { mode: 'boolean' }),
  responseBreachMinutes: integer('response_breach_minutes').default(0),
  resolutionBreachMinutes: integer('resolution_breach_minutes').default(0),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`)
});