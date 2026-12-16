/** Admins and superadmins: the accounts that must pass a second factor and may use the staff routes. */
export const STAFF_ROLES = ["admin", "superadmin"];

/** Whether a stored role is a staff role. An empty, missing or unknown role is not: it is a plain user's. */
export const isStaff = (role) => STAFF_ROLES.includes(role);
