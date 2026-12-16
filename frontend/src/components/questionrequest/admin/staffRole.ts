/** The roles the server lets into question moderation. Exact values: text that only contains "admin" is not staff. */
export const isStaffRole = (role?: string) =>
  role === "admin" || role === "superadmin";
