/** Роли в компании и что каждая может. Та же таблица — на сервере (server/src/roles.ts). */
export type Role = 'owner' | 'admin' | 'manager' | 'viewer';
export const ROLES: Role[] = ['owner', 'admin', 'manager', 'viewer'];
export const RANK: Record<Role, number> = { owner: 4, admin: 3, manager: 2, viewer: 1 };
export const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as string[]).includes(r);

/** Может ли роль внести это изменение. */
export function canChange(role: Role, kind: string, deleting: boolean): boolean {
  if (role === 'owner' || role === 'admin') return true;
  if (role === 'manager') return kind === 'booking' && !deleting; // брони: создать, изменить, отменить — но не удалить
  return false; // просмотр
}

/** Какие роли может выдавать (приглашением или сменой роли) этот участник. */
export function grantable(role: Role): Role[] {
  if (role === 'owner') return ['admin', 'manager', 'viewer'];
  if (role === 'admin') return ['manager', 'viewer'];
  return [];
}

/** Может ли actor управлять участником с ролью target (сменить роль, удалить). */
export const canManage = (actor: Role, target: Role) => target !== 'owner' && grantable(actor).includes(target);

/** Что можно делать в интерфейсе с этой ролью. Без входа и в своей компании — владелец. */
export function can(role: Role) {
  return {
    editBookings: role !== 'viewer',
    deleteBookings: role === 'owner' || role === 'admin',
    editVenues: role === 'owner' || role === 'admin',
    manageTeam: role === 'owner' || role === 'admin',
    /** Восстановление из файла, «удалить всё», примеры — заменяют данные всей компании. */
    manageData: role === 'owner',
  };
}
export type Can = ReturnType<typeof can>;
