// How a stored picture is named. No imports, so schemas and mail templates can read it.

export const PICTURE_PATH = /^\/api\/pictures\/([0-9a-f]{64})\.webp$/;

export const pathOf = (hash) => `/api/pictures/${hash}.webp`;
export const hashOf = (path) => PICTURE_PATH.exec(path)?.[1];

/** The content id a mail shows an uploaded picture by, or undefined for any other stored value. */
export function mailCid(path) {
  const hash = hashOf(path);
  return hash && `${hash}@rizzquiz`;
}
