import 'dotenv/config';
import { db } from './src/config/database.js';
import { companies, users } from './src/db/schema/index.js';
import { AuthService } from './src/services/auth.service.js';

async function seedAdminOperator() {
  console.log('🌱 Starting minimal seed (Admin + Operator)...\n');

  try {
    // 1. Criar uma empresa de exemplo
    console.log('📦 Creating company...');
    const [company] = await db.insert(companies).values({
      name: 'Empresa Exemplo LTDA',
      document: '00.000.000/0001-00',
      email: 'contato@exemplo.com',
      phone: '+55 11 99999-9999',
      city: 'São Paulo',
      state: 'SP',
      country: 'Brasil'
    }).returning();

    console.log(`✅ Created company: ${company.name}\n`);

    // 2. Criar usuário Admin
    console.log('👤 Creating users...');
    
    const adminPasswordHash = await AuthService.hashPassword('admin123');
    const operatorPasswordHash = await AuthService.hashPassword('operador123');

    const [admin] = await db.insert(users).values({
      name: 'Administrador do Sistema',
      email: 'admin@sistema.com.br',
      passwordHash: adminPasswordHash,
      role: 'admin',
      companyId: null // Admin não pertence a uma empresa específica
    }).returning();

    console.log(`✅ Created Admin user:`);
    console.log(`   📧 Email: ${admin.email}`);
    console.log(`   🔑 Password: admin123`);
    console.log(`   👤 Role: ${admin.role}\n`);

    // 3. Criar usuário Operador
    const [operator] = await db.insert(users).values({
      name: 'Operador do Sistema',
      email: 'operador@sistema.com.br',
      passwordHash: operatorPasswordHash,
      role: 'operator',
      companyId: company.id
    }).returning();

    console.log(`✅ Created Operator user:`);
    console.log(`   📧 Email: ${operator.email}`);
    console.log(`   🔑 Password: operador123`);
    console.log(`   👤 Role: ${operator.role}`);
    console.log(`   🏢 Company: ${company.name}\n`);

    console.log('✨ Seed completed successfully!\n');
    console.log('═══════════════════════════════════════════');
    console.log('🔑 CREDENCIAIS DE ACESSO');
    console.log('═══════════════════════════════════════════');
    console.log('\n📌 ADMINISTRADOR:');
    console.log(`   Email: admin@sistema.com.br`);
    console.log(`   Senha: admin123`);
    console.log(`   Acesso: Total ao sistema\n`);
    
    console.log('📌 OPERADOR:');
    console.log(`   Email: operador@sistema.com.br`);
    console.log(`   Senha: operador123`);
    console.log(`   Acesso: Gerenciar tickets e atendimento\n`);
    console.log('═══════════════════════════════════════════\n');

    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding database:', error);
    process.exit(1);
  }
}

seedAdminOperator();