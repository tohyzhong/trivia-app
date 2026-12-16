import React from "react";
import ActionButton from "../ActionButton";
import { canManage } from "./canManage";

interface RoleChange {
  label: string;
  newRole: string;
  type: "promote" | "demote";
}

// The role changes an account allows, by its role; who may make them is `canManage`.
const CHANGES: Record<string, RoleChange[]> = {
  superadmin: [{ label: "Demote to Admin", newRole: "admin", type: "demote" }],
  admin: [
    { label: "Demote to User", newRole: "user", type: "demote" },
    { label: "Promote to Superadmin", newRole: "superadmin", type: "promote" }
  ],
  user: [{ label: "Promote to Admin", newRole: "admin", type: "promote" }]
};

interface RoleActionsProps {
  viewerRole: string;
  targetRole: string;
  busy: boolean;
  onChange: (newRole: string) => void;
}

const RoleActions: React.FC<RoleActionsProps> = ({
  viewerRole,
  targetRole,
  busy,
  onChange
}) => (
  <>
    {(canManage(viewerRole, targetRole) ? (CHANGES[targetRole] ?? []) : []).map(
      ({ label, newRole, type }) => (
        <ActionButton
          key={label}
          className={type === "promote" ? "unban-button" : "ban-button"}
          onClick={() => onChange(newRole)}
          busy={busy}
        >
          {label}
        </ActionButton>
      )
    )}
  </>
);

export default RoleActions;
