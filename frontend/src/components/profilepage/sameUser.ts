/** Usernames are matched without regard to case, as the server does; two empty names are not the same player. */
export const sameUser = (a?: string, b?: string) =>
  Boolean(a) && Boolean(b) && a.toLowerCase() === b.toLowerCase();
