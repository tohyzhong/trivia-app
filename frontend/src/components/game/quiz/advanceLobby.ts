/** Asks the server to move the lobby past `round`; a request for a round the lobby already left is answered as done. */
export async function advanceLobby(
  lobbyId: string,
  round: number
): Promise<void> {
  await fetch(
    `${import.meta.env.VITE_API_URL}/api/lobby/advancelobby/${lobbyId}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ round })
    }
  );
}
