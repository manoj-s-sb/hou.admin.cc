import store from '../../store/store';

/**
 * Who gets the full ticket tools. Mirrors the backend's FULL_ACCESS_ROLES
 * (tickets/domain/constants.py) — the server is the real boundary (it filters the assign
 * list and rejects reassign / acknowledge / out-of-queue moves for everyone else); this only
 * decides which controls the screen shows.
 *
 *   full       — NOC, superadmins and the admin-tier roles: the full staff list, Acknowledge,
 *                Reassign, and moving a ticket out of the NOC queue.
 *   restricted — everyone else: their tickets go to the NOC first and the assign list is
 *                NOC members only.
 */
const FULL_ACCESS_ROLES = [
  'noc',
  'superadmin',
  'stancebeamadmin',
  'centuryadmin',
  'admin',
  'facilityadmin',
  'countrymanager',
  'regionalmanager',
];

export const NOC_ROLE = 'noc';

const myRoles = (): string[] => {
  const { permissions, user } = store.getState().auth;
  return [permissions?.role, ...(user?.userType ?? [])].filter(Boolean).map(r => String(r).toLowerCase());
};

export const isTicketFullAccess = (): boolean => myRoles().some(r => FULL_ACCESS_ROLES.includes(r));

/** True when the logged-in user is on the NOC team (role `noc`). */
export const isNocMember = (): boolean => myRoles().includes(NOC_ROLE);
