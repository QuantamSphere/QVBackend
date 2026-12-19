import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const rolePermissions: Record<string, Array<[string, string]>> = {
  SUPER_ADMIN: [['*', '*']],
  HR_ADMIN: [
    ['employees', 'read'], ['employees', 'write'],
    ['payroll', 'read'], ['payroll', 'write'],
    ['attendance', 'read'], ['attendance', 'write'],
    ['leave', 'read'], ['leave', 'approve'],
    ['documents', 'read'], ['documents', 'write'],
    ['reports', 'read'], ['audit', 'read'],
  ],
  HR_MANAGER: [
    ['employees', 'read:assigned'], ['attendance', 'read:assigned'],
    ['leave', 'read:assigned'], ['leave', 'approve:assigned'],
  ],
  EMPLOYEE: [
    ['profile', 'read:self'], ['payroll', 'read:self'],
    ['attendance', 'read:self'], ['leave', 'read:self'],
    ['leave', 'request:self'], ['documents', 'read:self'], ['ai', 'chat:self'],
  ],
};

async function main(): Promise<void> {
  for (const [roleName, permissions] of Object.entries(rolePermissions)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName, description: `${roleName.replaceAll('_', ' ')} role` },
    });
    for (const [resource, action] of permissions) {
      const permission = await prisma.permission.upsert({
        where: { resource_action: { resource, action } },
        update: {},
        create: { resource, action },
      });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }

  const initialPassword = process.env.INITIAL_ADMIN_PASSWORD;
  if (!initialPassword) {
    console.warn('INITIAL_ADMIN_PASSWORD is unset; seeded roles, but no administrator account was created.');
    return;
  }
  if (process.env.NODE_ENV !== 'development' && initialPassword.length < 12) {
    throw new Error('INITIAL_ADMIN_PASSWORD must contain at least 12 characters outside development.');
  }

  const email = (process.env.INITIAL_ADMIN_EMAIL ?? 'admin@peoplesphere.demo').trim().toLowerCase();
  const displayName = process.env.INITIAL_ADMIN_DISPLAY_NAME ?? 'QuantamSphereHRportal Administrator';
  const superAdminRole = await prisma.role.findUnique({ where: { name: 'SUPER_ADMIN' } });
  if (!superAdminRole) throw new Error('SUPER_ADMIN role was not seeded.');

  const existingAdmin = await prisma.user.findUnique({
    where: { email },
    include: { userRoles: { include: { role: true } } },
  });
  if (existingAdmin) {
    if (!existingAdmin.userRoles.some((entry) => entry.role.name === 'SUPER_ADMIN')) {
      throw new Error('Initial admin email already belongs to a non-administrator account.');
    }
    console.info(`Initial administrator ${email} already exists; password left unchanged.`);
    return;
  }

  await prisma.user.create({
    data: {
      email,
      displayName,
      passwordHash: await argon2.hash(initialPassword),
      mustChangePassword: true,
      userRoles: { create: { roleId: superAdminRole.id } },
    },
  });
  console.info(`Seeded ${email} as SUPER_ADMIN. Password change is required on first login.`);
}

main()
  .catch((error: unknown) => {
    console.error('Role and permission seed failed', error instanceof Error ? error.message : 'unknown error');
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());