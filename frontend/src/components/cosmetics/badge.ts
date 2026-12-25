/** What a player wears, one id or none of each kind; `colour` is the aura around a name. */
export interface Equipped {
  frame?: string | null;
  colour?: string | null;
  title?: string | null;
}

/** What the server says of a player beside their name, in a lobby, a ranking row or a profile. */
export interface Badge {
  level?: number;
  prestige?: number;
  equipped?: Equipped;
}

/** A lobby's members or join requests, as the server sends them: read through `badgeIn`. */
export type Members = Record<string, unknown>;

export const titleOf = ({ equipped }: Badge) => equipped?.title ?? undefined;

/** The badge in a lobby member's entry; a member stored before levels were kept has none. */
export const badgeIn = (member: unknown): Badge => {
  const { level, prestige, equipped } = (member ?? {}) as Badge;
  return {
    level: Number(level) || undefined,
    prestige: Number(prestige) || undefined,
    equipped
  };
};

/** A picture with what its player wears on it, as `CosmeticAvatar` takes it. */
export const avatarOf = (
  picture: string | undefined,
  badge: Badge,
  size: number
) => ({
  picture,
  frame: badge.equipped?.frame ?? undefined,
  title: titleOf(badge),
  prestige: badge.prestige,
  // The avatar counts the endless run's levels only after the last prestige.
  masterLevels: badge.level,
  size
});
