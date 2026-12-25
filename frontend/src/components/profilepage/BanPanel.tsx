import React from "react";
import { useBusy } from "../../hooks/useBusy";
import BanControl from "./BanControl";
import { canManage } from "./canManage";
import type { ManageUserProfile } from "./useManagedUser";
import type { SubmitBan } from "./useStaffActions";

interface BanPanelProps {
  user: ManageUserProfile;
  viewerRole: string;
  action: ReturnType<typeof useBusy>;
  submitBan: SubmitBan;
}

const BanPanel: React.FC<BanPanelProps> = ({
  user,
  viewerRole,
  action,
  submitBan
}) => (
  <div className="admin-actions phone-form">
    <h2>Manage User Status</h2>
    <div className="ban-info-details phone-form">
      <p>
        <strong>Chat Access Status:</strong>{" "}
        <span className={user.chatBan ? "banned" : "not-banned"}>
          {user.chatBan ? "Banned" : "Allowed"}
        </span>
      </p>
      <p>
        <strong>Game Access Status: </strong>{" "}
        <span className={user.gameBan ? "banned" : "not-banned"}>
          {user.gameBan ? "Banned" : "Allowed"}
        </span>
      </p>
    </div>

    {canManage(viewerRole, user.role) && (
      <>
        <BanControl
          kind="chat"
          user={user}
          action={action}
          onSubmit={(reason) =>
            submitBan("chatban", "chatBan", reason, "Error chat banning user")
          }
        />
        <BanControl
          kind="game"
          user={user}
          action={action}
          onSubmit={(reason) =>
            submitBan("ban", "gameBan", reason, "Error banning user")
          }
        />
      </>
    )}
  </div>
);

export default BanPanel;
