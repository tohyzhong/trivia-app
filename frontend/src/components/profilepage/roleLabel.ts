export const roleLabel = (role: string) =>
  role === "superadmin"
    ? "👑 Superadmin"
    : role === "admin"
      ? "🛡️ Admin"
      : "👤 User";
