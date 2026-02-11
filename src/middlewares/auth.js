import { db } from '../config/database.js';
import { users } from '../db/schema/index.js';
import { eq } from 'drizzle-orm';

export async function authenticate(request, reply) {
  try {
    await request.jwtVerify();
    
    // Buscar usuário completo do banco
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, request.user.id))
      .limit(1);

    if (!user || !user.isActive) {
      return reply.code(401).send({ 
        error: 'Unauthorized',
        message: 'User not found or inactive' 
      });
    }

    // Adicionar usuário completo ao request
    request.currentUser = user;
    
  } catch (err) {
    return reply.code(401).send({ 
      error: 'Unauthorized',
      message: 'Invalid or expired token' 
    });
  }
}