import React, { useRef, useState } from "react";
import { useParams } from "react-router-dom";
import "../../styles/friendslist.css";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { motion } from "framer-motion";
import GameBanNotice from "../GameBanNotice";
import { sameUser } from "./sameUser";
import FriendRows from "./FriendRows";
import { friendColumns } from "./friendColumns";
import { useFriendLists } from "./useFriendLists";
import { useFriendResponses } from "./useFriendResponses";

const emptyTextFor = (incoming: boolean, isOwner: boolean, username: string) =>
  incoming
    ? "You have no incoming friend requests."
    : isOwner
      ? "You have no friends yet."
      : `${username} has no friends yet.`;

// The count is left out until the list has loaded: 0 would be a guess.
const toggleLabel = (incoming: boolean, requests?: number) =>
  incoming
    ? "Back to Friends List"
    : requests === undefined
      ? "Incoming Friend Requests"
      : `Incoming Friend Requests (${requests})`;

const FriendsList: React.FC = () => {
  const [renderIncoming, setRenderIncoming] = useState<boolean>(false);

  // Relevent usernames
  const { username } = useParams<{ username: string }>();
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const gameBanned = useSelector((state: RootState) => state.user.gameBan);
  const isOwner = sameUser(loggedInUser, username);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const { lists, failed, fetchFriends } = useFriendLists({
    username,
    loggedInUser,
    isOwner,
    renderIncoming
  });
  const { busy, accept, decline } = useFriendResponses({
    loggedInUser,
    renderIncoming,
    refetch: fetchFriends,
    headingRef
  });

  const columnDefs = friendColumns({
    isOwner,
    incoming: renderIncoming,
    gameBanned,
    busy,
    onAccept: accept,
    onDecline: decline
  });

  const shown = lists?.[renderIncoming ? "incoming" : "mutual"];

  const emptyText = emptyTextFor(renderIncoming, isOwner, username);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="friendslist-container">
        <h2 ref={headingRef} tabIndex={-1}>
          {" "}
          {username}&apos;s Friends
        </h2>
        {isOwner && (
          <button
            type="button"
            className="incoming-friend-requests-button"
            onClick={() => setRenderIncoming(!renderIncoming)}
          >
            {toggleLabel(renderIncoming, lists?.incoming.length)}
          </button>
        )}

        {gameBanned && renderIncoming && <GameBanNotice />}

        <FriendRows
          // A failed refresh keeps the list that is already shown.
          failed={failed && !lists}
          shown={shown}
          emptyText={emptyText}
          columnDefs={columnDefs}
        />
      </div>
    </motion.div>
  );
};

export default FriendsList;
