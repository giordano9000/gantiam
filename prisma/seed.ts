import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

// ---------------------------------------------------------------------------
// Module definitions
// ---------------------------------------------------------------------------

interface ModuleDef {
  slug: string;
  name: string;
  description: string;
  isCore: boolean;
}

const MODULES: ModuleDef[] = [
  // Core modules
  { slug: 'projects', name: 'Projects', description: 'Project management and tracking', isCore: true },
  { slug: 'tasks', name: 'Tasks', description: 'Task management with workflows', isCore: true },
  { slug: 'timesheets', name: 'Timesheets', description: 'Time tracking and reporting', isCore: true },
  { slug: 'teams', name: 'Teams', description: 'Team management and collaboration', isCore: true },
  { slug: 'clients', name: 'Clients', description: 'Client relationship management', isCore: true },
  { slug: 'resources', name: 'Resources', description: 'Resource planning and allocation', isCore: true },
  // Additional modules
  { slug: 'billing', name: 'Billing', description: 'Invoicing and billing management', isCore: false },
  { slug: 'notifications', name: 'Notifications', description: 'In-app and email notifications', isCore: false },
  { slug: 'audit-log', name: 'Audit Log', description: 'Activity and change tracking', isCore: false },
  { slug: 'files', name: 'Files', description: 'File storage and management', isCore: false },
  { slug: 'comments', name: 'Comments', description: 'Threaded comments on entities', isCore: false },
  { slug: 'dashboard', name: 'Dashboard', description: 'Customisable dashboards and widgets', isCore: false },
  { slug: 'workflow', name: 'Workflow', description: 'Custom workflow engine', isCore: false },
  { slug: 'tags', name: 'Tags', description: 'Tagging and labelling system', isCore: false },
  { slug: 'calendar', name: 'Calendar', description: 'Calendar views and scheduling', isCore: false },
  { slug: 'permissions', name: 'Permissions', description: 'Advanced RBAC and permission management', isCore: false },
];

// Actions that apply to every resource within a module
const ACTIONS = ['create', 'read', 'update', 'delete'] as const;

// Map each module slug to the resources it governs.
// When a module slug matches a Prisma model, use that; otherwise default to
// the slug name itself as the resource name.
const MODULE_RESOURCES: Record<string, string[]> = {
  projects: ['project', 'milestone'],
  tasks: ['task', 'task-assignment', 'task-dependency'],
  timesheets: ['timesheet'],
  teams: ['team', 'team-member'],
  clients: ['client', 'client-contact'],
  resources: ['resource', 'resource-allocation', 'resource-availability'],
  billing: ['invoice', 'invoice-item'],
  notifications: ['notification'],
  'audit-log': ['audit-log'],
  files: ['file'],
  comments: ['comment'],
  dashboard: ['dashboard', 'widget'],
  workflow: ['workflow', 'workflow-status', 'workflow-transition'],
  tags: ['tag', 'tag-assignment'],
  calendar: ['calendar-event'],
  permissions: ['role', 'permission', 'role-permission'],
};

// ---------------------------------------------------------------------------
// Role permission mappings
// ---------------------------------------------------------------------------

// Permissions that each role should *not* receive (everything else is granted).
// admin  -> all permissions
// manager -> everything except permission management mutations
// member  -> read on most, create/update on own resources (tasks, timesheets, comments, files)
const MEMBER_WRITABLE_MODULES = new Set([
  'tasks',
  'timesheets',
  'comments',
  'files',
  'tags',
]);

// ---------------------------------------------------------------------------
// Seed functions
// ---------------------------------------------------------------------------

async function seedModules(): Promise<Map<string, string>> {
  console.log('Seeding modules...');
  const moduleMap = new Map<string, string>();

  for (const mod of MODULES) {
    const created = await prisma.module.upsert({
      where: { slug: mod.slug },
      update: {
        name: mod.name,
        description: mod.description,
        isCore: mod.isCore,
      },
      create: {
        slug: mod.slug,
        name: mod.name,
        description: mod.description,
        isCore: mod.isCore,
        version: '1.0.0',
        dependencies: [],
        config: {},
      },
    });
    moduleMap.set(mod.slug, created.id);
  }

  console.log(`  Created ${moduleMap.size} modules`);
  return moduleMap;
}

async function seedPermissions(): Promise<Map<string, string>> {
  console.log('Seeding permissions...');
  const permissionMap = new Map<string, string>();

  for (const mod of MODULES) {
    const resources = MODULE_RESOURCES[mod.slug] ?? [mod.slug];
    for (const resource of resources) {
      for (const action of ACTIONS) {
        const key = `${mod.slug}:${action}:${resource}`;
        const perm = await prisma.permission.upsert({
          where: {
            module_action_resource: {
              module: mod.slug,
              action,
              resource,
            },
          },
          update: {},
          create: {
            module: mod.slug,
            action,
            resource,
            description: `${action} ${resource} (${mod.name})`,
          },
        });
        permissionMap.set(key, perm.id);
      }
    }
  }

  console.log(`  Created ${permissionMap.size} permissions`);
  return permissionMap;
}

async function seedDemoTenant(
  moduleMap: Map<string, string>,
  permissionMap: Map<string, string>,
) {
  console.log('Seeding demo tenant "Acme Corp"...');

  // 1. Create tenant -----------------------------------------------------------
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'acme' },
    update: { name: 'Acme Corp' },
    create: {
      name: 'Acme Corp',
      slug: 'acme',
      plan: 'PROFESSIONAL',
      status: 'ACTIVE',
      timezone: 'America/New_York',
      locale: 'en',
      settings: {},
      metadata: {},
    },
  });

  console.log(`  Tenant: ${tenant.name} (${tenant.id})`);

  // 2. Create roles ------------------------------------------------------------
  const allPermissionIds = Array.from(permissionMap.values());

  // -- admin: all permissions
  const adminRole = await prisma.role.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'admin' } },
    update: { description: 'Full access administrator' },
    create: {
      tenantId: tenant.id,
      name: 'admin',
      description: 'Full access administrator',
      isSystem: true,
    },
  });

  // -- manager: everything except permissions-module mutations
  const managerPermissionIds = Array.from(permissionMap.entries())
    .filter(([key]) => {
      if (key.startsWith('permissions:')) {
        const action = key.split(':')[1];
        return action === 'read';
      }
      return true;
    })
    .map(([, id]) => id);

  const managerRole = await prisma.role.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'manager' } },
    update: { description: 'Manager with broad access' },
    create: {
      tenantId: tenant.id,
      name: 'manager',
      description: 'Manager with broad access',
      isSystem: true,
    },
  });

  // -- member: read on everything, write only on own-resource modules
  const memberPermissionIds = Array.from(permissionMap.entries())
    .filter(([key]) => {
      const [mod, action] = key.split(':');
      if (action === 'read') return true;
      return MEMBER_WRITABLE_MODULES.has(mod);
    })
    .map(([, id]) => id);

  const memberRole = await prisma.role.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'member' } },
    update: { description: 'Regular team member' },
    create: {
      tenantId: tenant.id,
      name: 'member',
      description: 'Regular team member',
      isSystem: true,
    },
  });

  console.log('  Roles created: admin, manager, member');

  // Assign permissions to roles ------------------------------------------------
  const assignPermissions = async (roleId: string, permIds: string[]) => {
    for (const permId of permIds) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId, permissionId: permId },
        },
        update: {},
        create: { roleId, permissionId: permId },
      });
    }
  };

  await assignPermissions(adminRole.id, allPermissionIds);
  await assignPermissions(managerRole.id, managerPermissionIds);
  await assignPermissions(memberRole.id, memberPermissionIds);

  console.log('  Role permissions assigned');

  // 3. Create demo admin user --------------------------------------------------
  const BCRYPT_SALT_ROUNDS = 12;
  const passwordHash = await bcrypt.hash('password123', BCRYPT_SALT_ROUNDS);

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@acme.com' },
    update: {
      firstName: 'Admin',
      lastName: 'User',
      passwordHash,
    },
    create: {
      email: 'admin@acme.com',
      passwordHash,
      firstName: 'Admin',
      lastName: 'User',
      isActive: true,
      emailVerified: true,
    },
  });

  // Link user to tenant
  await prisma.tenantUser.upsert({
    where: {
      tenantId_userId: { tenantId: tenant.id, userId: adminUser.id },
    },
    update: { roleId: adminRole.id },
    create: {
      tenantId: tenant.id,
      userId: adminUser.id,
      roleId: adminRole.id,
      isOwner: true,
      status: 'ACTIVE',
    },
  });

  console.log(`  Admin user: admin@acme.com (${adminUser.id})`);

  // 4. Enable core modules for the tenant --------------------------------------
  for (const mod of MODULES.filter((m) => m.isCore)) {
    const moduleId = moduleMap.get(mod.slug)!;
    await prisma.tenantModule.upsert({
      where: {
        tenantId_moduleId: { tenantId: tenant.id, moduleId },
      },
      update: { enabled: true },
      create: {
        tenantId: tenant.id,
        moduleId,
        enabled: true,
        config: {},
      },
    });
  }

  console.log('  Core modules enabled');

  // 5. Default workflow --------------------------------------------------------
  const workflow = await prisma.workflow.upsert({
    where: {
      tenantId_name: { tenantId: tenant.id, name: 'Default Task Workflow' },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Default Task Workflow',
      entity: 'task',
      isDefault: true,
    },
  });

  const statusDefs = [
    { name: 'To Do', slug: 'todo', color: '#6B7280', sortOrder: 0, isInitial: true, isFinal: false },
    { name: 'In Progress', slug: 'in_progress', color: '#3B82F6', sortOrder: 1, isInitial: false, isFinal: false },
    { name: 'In Review', slug: 'in_review', color: '#F59E0B', sortOrder: 2, isInitial: false, isFinal: false },
    { name: 'Done', slug: 'done', color: '#10B981', sortOrder: 3, isInitial: false, isFinal: true },
  ];

  const workflowStatuses: Record<string, string> = {};

  for (const sd of statusDefs) {
    const ws = await prisma.workflowStatus.upsert({
      where: {
        workflowId_slug: { workflowId: workflow.id, slug: sd.slug },
      },
      update: { name: sd.name, color: sd.color, sortOrder: sd.sortOrder },
      create: {
        workflowId: workflow.id,
        name: sd.name,
        slug: sd.slug,
        color: sd.color,
        sortOrder: sd.sortOrder,
        isInitial: sd.isInitial,
        isFinal: sd.isFinal,
      },
    });
    workflowStatuses[sd.slug] = ws.id;
  }

  // Allowed transitions: todo -> in_progress -> in_review -> done (plus back-steps)
  const transitions = [
    { from: 'todo', to: 'in_progress', name: 'Start' },
    { from: 'in_progress', to: 'in_review', name: 'Submit for Review' },
    { from: 'in_review', to: 'done', name: 'Approve' },
    { from: 'in_review', to: 'in_progress', name: 'Request Changes' },
    { from: 'in_progress', to: 'todo', name: 'Move Back to To Do' },
  ];

  for (const t of transitions) {
    const fromId = workflowStatuses[t.from];
    const toId = workflowStatuses[t.to];
    await prisma.workflowTransition.upsert({
      where: {
        workflowId_fromStatusId_toStatusId: {
          workflowId: workflow.id,
          fromStatusId: fromId,
          toStatusId: toId,
        },
      },
      update: { name: t.name },
      create: {
        workflowId: workflow.id,
        fromStatusId: fromId,
        toStatusId: toId,
        name: t.name,
      },
    });
  }

  console.log('  Default workflow created with 4 statuses and 5 transitions');

  // 6. Sample data -------------------------------------------------------------

  // -- Clients
  const client1 = await prisma.client.upsert({
    where: { id: seedId('client-1') },
    update: {},
    create: {
      id: seedId('client-1'),
      tenantId: tenant.id,
      name: 'Globex Corporation',
      email: 'contact@globex.com',
      company: 'Globex Corporation',
      website: 'https://globex.com',
      status: 'ACTIVE',
      billingRate: 150,
      currency: 'USD',
    },
  });

  const client2 = await prisma.client.upsert({
    where: { id: seedId('client-2') },
    update: {},
    create: {
      id: seedId('client-2'),
      tenantId: tenant.id,
      name: 'Initech',
      email: 'info@initech.com',
      company: 'Initech',
      website: 'https://initech.com',
      status: 'ACTIVE',
      billingRate: 125,
      currency: 'USD',
    },
  });

  console.log('  2 clients created');

  // -- Team
  const team = await prisma.team.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'Engineering' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Engineering',
      description: 'Core engineering team',
    },
  });

  await prisma.teamMember.upsert({
    where: { teamId_userId: { teamId: team.id, userId: adminUser.id } },
    update: {},
    create: {
      teamId: team.id,
      userId: adminUser.id,
      role: 'lead',
    },
  });

  console.log('  1 team created (Engineering)');

  // -- Projects
  const project1 = await prisma.project.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'WEB-001' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Website Redesign',
      description: 'Complete redesign of the corporate website with modern UI/UX',
      code: 'WEB-001',
      status: 'ACTIVE',
      priority: 'HIGH',
      clientId: client1.id,
      budget: 75000,
      currency: 'USD',
      startDate: new Date('2024-01-15'),
      endDate: new Date('2024-06-30'),
      progress: 35,
    },
  });

  const project2 = await prisma.project.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'API-002' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'API Platform v2',
      description: 'Build the next generation REST + GraphQL API platform',
      code: 'API-002',
      status: 'PLANNING',
      priority: 'CRITICAL',
      clientId: client2.id,
      budget: 120000,
      currency: 'USD',
      startDate: new Date('2024-03-01'),
      endDate: new Date('2024-12-31'),
      progress: 0,
    },
  });

  console.log('  2 projects created');

  // -- Assign team to project 1
  await prisma.projectTeam.upsert({
    where: {
      projectId_teamId: { projectId: project1.id, teamId: team.id },
    },
    update: {},
    create: { projectId: project1.id, teamId: team.id },
  });

  // -- Tasks (5 total)
  const taskData = [
    {
      tenantId: tenant.id,
      projectId: project1.id,
      title: 'Design homepage mockups',
      description: 'Create high-fidelity mockups for the new homepage layout',
      status: 'done',
      priority: 'HIGH' as const,
      estimatedHours: 16,
    },
    {
      tenantId: tenant.id,
      projectId: project1.id,
      title: 'Implement responsive navigation',
      description: 'Build the responsive hamburger menu and desktop nav bar',
      status: 'in_progress',
      priority: 'HIGH' as const,
      estimatedHours: 12,
    },
    {
      tenantId: tenant.id,
      projectId: project1.id,
      title: 'Set up CI/CD pipeline',
      description: 'Configure GitHub Actions for automated testing and deployment',
      status: 'in_review',
      priority: 'MEDIUM' as const,
      estimatedHours: 8,
    },
    {
      tenantId: tenant.id,
      projectId: project2.id,
      title: 'Define API schema',
      description: 'Create OpenAPI 3.0 specification for all endpoints',
      status: 'todo',
      priority: 'CRITICAL' as const,
      estimatedHours: 24,
    },
    {
      tenantId: tenant.id,
      projectId: project2.id,
      title: 'Database schema design',
      description: 'Design the relational schema for the API platform',
      status: 'todo',
      priority: 'CRITICAL' as const,
      estimatedHours: 20,
    },
  ];

  for (const td of taskData) {
    await prisma.task.create({ data: td });
  }

  console.log('  5 tasks created');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Generates a deterministic UUID-v4-like string from a human-readable key so
 * that the seed script is idempotent when using upsert by id.
 */
function seedId(key: string): string {
  const crypto = require('crypto');
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    '4' + hash.slice(13, 16),
    ((parseInt(hash.slice(16, 17), 16) & 0x3) | 0x8).toString(16) + hash.slice(17, 20),
    hash.slice(20, 32),
  ].join('-');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== SaaS Platform Seed ===\n');

  const moduleMap = await seedModules();
  const permissionMap = await seedPermissions();
  await seedDemoTenant(moduleMap, permissionMap);

  console.log('\nSeed completed successfully.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
