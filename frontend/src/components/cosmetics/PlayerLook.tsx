import React from "react";
import Aura from "./Aura";
import TitlePlate from "./TitlePlate";
import { avatarOf, titleOf, type Badge } from "./badge";

interface PlayerLookProps {
  name: string;
  badge?: Badge;
  picture?: string;
  /** The picture's size; without one the look is the name alone, for a picture drawn elsewhere. */
  size?: number;
  large?: boolean;
  /** The title under the name; left out where the row has no room for it. */
  plate?: boolean;
  /** What else stands under the name. */
  children?: React.ReactNode;
}

/** A player as everyone sees them: picture, name and title in what they wear. */
const PlayerLook: React.FC<PlayerLookProps> = ({
  name,
  badge = {},
  picture,
  size,
  large,
  plate = true,
  children
}) => (
  <Aura
    aura={badge.equipped?.colour ?? undefined}
    name={name}
    large={large}
    avatar={size ? avatarOf(picture, badge, size) : undefined}
  >
    {plate && <TitlePlate title={titleOf(badge)} />}
    {children}
  </Aura>
);

export default PlayerLook;
