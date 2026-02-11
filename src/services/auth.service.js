import bcrypt from 'bcrypt';
import { db } from '../config/database.js';
import { users } from '../db/schema/index.js';
import { eq } from 'drizzle-orm';

export class AuthService {
  static async hashPassword(password) {
    return bcrypt.hash(password, 10);
  }

  static async comparePassword(password, hash) {
    return bcrypt.compare(password, hash);
  }

  static async register(userData) {
    const passwordHash = await this.hashPassword(userData.password);
    
    const [user] = await db.insert(users).values({
      ...userData,
      passwordHash,
      password: undefined
    }).returning();

    return this.sanitizeUser(user);
  }

  static async login(email, password) {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user) {
      throw new Error('Invalid credentials');
    }

    if (!user.isActive) {
      throw new Error('User account is inactive');
    }

    const isValidPassword = await this.comparePassword(password, user.passwordHash);
    
    if (!isValidPassword) {
      throw new Error('Invalid credentials');
    }

    // Atualizar último login
    await db
      .update(users)
      .set({ 
        lastLoginAt: new Date().toISOString() 
      })
      .where(eq(users.id, user.id));

    return this.sanitizeUser(user);
  }

  static sanitizeUser(user) {
    const { passwordHash, ...sanitized } = user;
    return sanitized;
  }
}