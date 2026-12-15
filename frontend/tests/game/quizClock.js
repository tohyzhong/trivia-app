// The socket the quiz screens listen on, and the server clock it reports. This module imports nothing
// from the app, so a test file can load it inside a `vi.mock` factory without a cycle.

// The server's clock is T0 plus the (faked) time that has passed since the test began.
export const T0 = Date.parse("2026-01-01T00:00:00.000Z");
export const iso = (ms) => new Date(T0 + ms).toISOString();
let began = 0;
export const markStart = () => {
  began = performance.now();
};
const elapsed = () => performance.now() - began;

export const listeners = new Map();
const emitWithAck = async () => ({ serverNow: iso(elapsed()) });
export const fakeSocket = {
  on: (event, handler) => listeners.set(event, handler),
  off: (event) => listeners.delete(event),
  timeout: () => ({ emitWithAck })
};
