// The server makes every lobby id with crypto.randomUUID(): a lowercase version 4 UUID.
const LOBBY_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Whether `id`, as read from a link, is in the format the server gives lobby ids. */
export const isLobbyId = (id: string | undefined): id is string =>
  LOBBY_ID.test(id ?? "");
