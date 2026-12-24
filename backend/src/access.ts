// Turns the roles and permissions tables into what the API and apps use.
import { EntityManager, In } from 'typeorm';
import { Role, RoleUser, User, Vendor } from './entities';

/** What the dashboard lets an admin tick, and the permissions behind each box. */
export const PERMISSION_GROUPS = {
  products: ['products.create', 'products.update', 'products.delete'],
  categories: ['categories.manage'],
  brands: ['brands.manage'],
  promotions: ['promotions.manage'],
  orders: ['orders.view_all', 'orders.update_status'],
} as const;
export type PermissionGroup = keyof typeof PERMISSION_GROUPS;
export type PermissionName = (typeof PERMISSION_GROUPS)[PermissionGroup][number];
export const GROUPS = Object.keys(PERMISSION_GROUPS) as PermissionGroup[];

/** Roles the code relies on: they cannot be renamed or deleted. */
export const SYSTEM_ROLES = ['admin', 'vendor', 'customer', 'moderator'];

const names = (role: Role) => role.grants.map((grant) => grant.permission.name);

export function describeRole(role: Role) {
  const owned = names(role);
  return {
    id: role.id,
    name: role.displayName,
    permissions: GROUPS.filter((group) => PERMISSION_GROUPS[group].some((name) => owned.includes(name))),
  };
}

/** Users with their `role` and `staffRole`, in the same order. */
export async function describeUsers(db: EntityManager, users: User[]) {
  const links = users.length
    ? await db.find(RoleUser, {
        where: { userId: In(users.map((user) => user.id)) },
        relations: { role: { grants: { permission: true } } },
        order: { id: 'ASC' },
      })
    : [];

  return users.map((user) => {
    const roles = links
      .filter((link) => link.userId === user.id && link.role.isActive)
      .map((link) => link.role);
    const isAdmin = roles.some((role) => role.name === 'admin');
    const staff = isAdmin ? [] : roles.filter((role) => role.name !== 'customer');
    return {
      public: {
        id: user.id,
        email: user.email,
        name: [user.firstName, user.lastName].filter(Boolean).join(' '),
        role: isAdmin ? ('admin' as const) : staff.length ? ('staff' as const) : ('customer' as const),
        staffRole: staff.length ? describeRole(staff[0]) : null,
        createdAt: user.createdAt,
      },
      permissions: new Set(staff.flatMap(names)),
      isVendor: staff.some((role) => role.name === 'vendor'),
    };
  });
}

/** The logged-in person. */
export async function loadPrincipal(db: EntityManager, id: number) {
  const user = await db.findOneBy(User, { id });
  if (!user || !user.isActive) return null;
  const [described] = await describeUsers(db, [user]);
  const store = described.isVendor ? await db.findOneBy(Vendor, { userId: id, status: 'active' }) : null;
  return {
    ...described.public,
    permissions: described.permissions,
    isVendor: described.isVendor,
    vendorId: store?.id ?? null,
  };
}
export type Principal = NonNullable<Awaited<ReturnType<typeof loadPrincipal>>>;

export function publicUser({ permissions, isVendor, vendorId, ...user }: Principal) {
  return user;
}
