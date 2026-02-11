# Sistema de Gerenciamento de Projetos e Chamados SaaS

Sistema backend completo para gerenciamento de projetos e tickets de suporte com controle de SLA e notificações.

## 🚀 Tecnologias

- **Node.js** - Runtime JavaScript
- **Fastify** - Framework web de alta performance
- **Drizzle ORM** - ORM TypeScript-first
- **SQLite** - Banco de dados
- **JWT** - Autenticação
- **Bcrypt** - Hash de senhas
- **Zod** - Validação de schemas

## 📋 Funcionalidades

### ✅ Autenticação e Autorização
- Login/Registro com JWT
- Controle de acesso baseado em papéis (RBAC)
- Roles: Admin, Cliente, Operador

### ✅ Gestão de Empresas
- Múltiplas empresas (multi-tenancy)
- Isolamento de dados por empresa

### ✅ Gestão de Usuários
- CRUD completo
- Vinculação a empresas
- Controle de status (ativo/inativo)

### ✅ Gestão de Projetos
- Criação e acompanhamento
- Membros com diferentes papéis
- Status e prioridades

### ✅ Sistema de Tickets
- Criação e atribuição
- Mensagens (públicas e internas)
- Histórico de alterações
- Anexos
- Categorias e prioridades

### ✅ SLA (Service Level Agreement)
- Configuração por empresa/categoria/prioridade
- Métricas de resposta e resolução
- Alertas de violação
- Dashboard de cumprimento

### ✅ Notificações
- Sistema flexível de notificações
- Múltiplos tipos de eventos
- Preferências por usuário
- Canais: Email, Push, In-app

## 📦 Instalação

```bash
# Instalar dependências
npm install

# Configurar variáveis de ambiente
cp .env.example .env
# Edite o arquivo .env conforme necessário

# Gerar migrations
npm run db:generate

# Executar migrations
npm run db:migrate

# Iniciar servidor em desenvolvimento
npm run dev

# Iniciar servidor em produção
npm start
```

## 🗄️ Estrutura do Banco de Dados

### Tabelas Principais

- **companies** - Empresas do sistema
- **users** - Usuários (admin, client, operator)
- **projects** - Projetos
- **project_members** - Membros dos projetos
- **tickets** - Chamados/Tickets
- **ticket_messages** - Mensagens dos tickets
- **ticket_attachments** - Anexos
- **ticket_history** - Histórico de alterações
- **slas** - Configurações de SLA
- **sla_metrics** - Métricas de cumprimento
- **notifications** - Notificações
- **notification_preferences** - Preferências de notificação

## 🔑 Autenticação

Todas as rotas exceto `/api/auth/login` e `/api/auth/register` requerem autenticação via JWT.

**Header de autenticação:**
```
Authorization: Bearer <seu_token_jwt>
```

## 📡 Endpoints da API

### Autenticação

#### POST /api/auth/register
Registrar novo usuário

**Body:**
```json
{
  "name": "João Silva",
  "email": "joao@empresa.com",
  "password": "senha123",
  "role": "client",
  "companyId": 1
}
```

**Response:**
```json
{
  "user": {
    "id": 1,
    "name": "João Silva",
    "email": "joao@empresa.com",
    "role": "client"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### POST /api/auth/login
Fazer login

**Body:**
```json
{
  "email": "joao@empresa.com",
  "password": "senha123"
}
```

**Response:**
```json
{
  "user": { ... },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### GET /api/auth/me
Obter dados do usuário logado

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "user": {
    "id": 1,
    "name": "João Silva",
    "email": "joao@empresa.com",
    "role": "client",
    "companyId": 1
  }
}
```

### Tickets

#### GET /api/tickets
Listar tickets

**Regras de acesso:**
- Admin: vê todos os tickets
- Operador: vê tickets da sua empresa
- Cliente: vê apenas tickets que criou

**Response:**
```json
{
  "tickets": [
    {
      "id": 1,
      "title": "Erro no sistema",
      "description": "Descrição do problema",
      "status": "open",
      "priority": "high",
      "category": "bug",
      "createdBy": 1,
      "assignedTo": 2,
      "createdAt": "2024-01-01T10:00:00.000Z"
    }
  ]
}
```

#### POST /api/tickets
Criar novo ticket

**Body:**
```json
{
  "title": "Erro ao fazer login",
  "description": "Não consigo fazer login no sistema",
  "priority": "high",
  "category": "bug",
  "projectId": 1
}
```

**Response:**
```json
{
  "ticket": {
    "id": 5,
    "title": "Erro ao fazer login",
    "status": "open",
    ...
  }
}
```

#### PATCH /api/tickets/:id
Atualizar ticket

**Permissões:** Apenas operadores e admins

**Body:**
```json
{
  "status": "in_progress",
  "assignedTo": 3,
  "priority": "urgent"
}
```

#### POST /api/tickets/:id/messages
Adicionar mensagem ao ticket

**Body:**
```json
{
  "message": "Estamos investigando o problema",
  "isInternal": false
}
```

**Nota:** Clientes não podem criar mensagens internas

#### GET /api/tickets/:id/messages
Listar mensagens do ticket

**Nota:** Clientes não veem mensagens internas

### Notificações

#### GET /api/notifications
Listar notificações do usuário

**Query params:**
- `limit` (default: 50)
- `onlyUnread` (boolean)

**Response:**
```json
{
  "notifications": [
    {
      "id": 1,
      "type": "ticket_assigned",
      "title": "Ticket Atribuído",
      "message": "Ticket #5 foi atribuído a você",
      "isRead": false,
      "priority": "normal",
      "actionUrl": "/tickets/5",
      "createdAt": "2024-01-01T10:00:00.000Z"
    }
  ]
}
```

#### PATCH /api/notifications/:id/read
Marcar notificação como lida

#### POST /api/notifications/read-all
Marcar todas as notificações como lidas

#### GET /api/notifications/preferences
Obter preferências de notificação

## 🎭 Controle de Acesso (RBAC)

### Admin
- Acesso total ao sistema
- Pode gerenciar todas as empresas
- Pode ver e modificar todos os tickets
- Pode atribuir roles

### Operador
- Acessa tickets de todas as empresas (ou apenas da sua, dependendo da configuração)
- Pode atualizar status e atribuir tickets
- Pode criar mensagens internas
- Recebe notificações de novos tickets

### Cliente
- Acessa apenas dados da própria empresa
- Pode criar tickets
- Vê apenas tickets que criou
- Não vê mensagens internas
- Não pode atribuir ou mudar status

## 📊 Sistema de SLA

### Configuração
SLAs são configurados por:
- Empresa
- Prioridade do ticket
- Categoria do ticket

### Métricas
- Tempo de primeira resposta
- Tempo de resolução
- Indicadores de cumprimento
- Minutos de violação

### Alertas
- Avisos quando próximo do vencimento
- Notificações de violação
- Dashboard de métricas

## 🔧 Drizzle Studio

Para visualizar e editar o banco de dados:

```bash
npm run db:studio
```

Acesse: http://localhost:4983

## 📝 Comandos Úteis

```bash
# Desenvolvimento com hot reload
npm run dev

# Gerar nova migration após alterar schema
npm run db:generate

# Aplicar migrations
npm run db:migrate

# Abrir Drizzle Studio
npm run db:studio

# Produção
npm start
```

## 🏗️ Próximos Passos

Para estender o sistema, considere adicionar:

1. **Rotas de Projetos** - CRUD completo de projetos
2. **Rotas de Empresas** - Gestão de empresas
3. **Upload de Arquivos** - Sistema de anexos
4. **Webhooks** - Integração com sistemas externos
5. **Relatórios** - Dashboard com métricas
6. **Email** - Envio de notificações por email
7. **WebSockets** - Notificações em tempo real
8. **Paginação** - Para listas grandes
9. **Filtros avançados** - Busca e filtros nos tickets
10. **Testes** - Testes unitários e de integração

## 📄 Licença

MIT