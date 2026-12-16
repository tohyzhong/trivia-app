/** Who may moderate whom: a superadmin any account, an admin only a plain user's (an account without a role is one). */
export const canManage = (viewerRole: string, targetRole: string | undefined) =>
  viewerRole === "superadmin" ||
  (viewerRole === "admin" &&
    targetRole !== "admin" &&
    targetRole !== "superadmin");
