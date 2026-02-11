/**
 * Middleware para verificar se o usuário tem a role necessária
 * @param {string[]} allowedRoles - Array de roles permitidas
 */
export function requireRole(allowedRoles) {
  return async (request, reply) => {
    const user = request.currentUser;
    
    if (!user) {
      return reply.code(401).send({ 
        error: 'Unauthorized',
        message: 'Authentication required' 
      });
    }

    if (!allowedRoles.includes(user.role)) {
      return reply.code(403).send({ 
        error: 'Forbidden',
        message: `Access denied. Required roles: ${allowedRoles.join(', ')}` 
      });
    }
  };
}

/**
 * Middleware para verificar se o usuário pertence à mesma empresa
 */
export async function checkCompanyAccess(request, reply) {
  const user = request.currentUser;
  const resourceCompanyId = 
    request.params.companyId || 
    request.body?.companyId || 
    request.query?.companyId;

  // Admin pode acessar qualquer empresa
  if (user.role === 'admin') {
    return;
  }

  // Clientes e operadores só podem acessar dados da própria empresa
  if (user.companyId !== parseInt(resourceCompanyId)) {
    return reply.code(403).send({ 
      error: 'Forbidden',
      message: 'You can only access data from your own company' 
    });
  }
}

/**
 * Middleware para verificar se usuário pode acessar um ticket
 */
export async function checkTicketAccess(request, reply) {
  const user = request.currentUser;
  
  // Admin pode acessar qualquer ticket
  if (user.role === 'admin') {
    return;
  }

  // Operadores podem acessar todos os tickets
  if (user.role === 'operator') {
    return;
  }

  // Clientes só podem acessar tickets da própria empresa
  // A verificação adicional será feita no controller
}