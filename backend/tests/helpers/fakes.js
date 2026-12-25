// Owned fakes for the two outside boundaries the routes call: outgoing mail and Socket.IO.

function createMailFake() {
  const sent = [];
  let nextFailure = null;

  return {
    sent,
    // The transport the shared mailer sends through (see utils/mail.js `setTransport`).
    transport: {
      async sendMail({ to, subject, text, html, attachments }) {
        if (nextFailure) {
          const failure = nextFailure;
          nextFailure = null;
          throw failure;
        }
        sent.push({ to, subject, text, html, attachments });
      }
    },
    rejectNext() {
      nextFailure = new Error("smtp down");
    },
    to(address) {
      return sent.filter((message) => message.to === address);
    },
    reset() {
      sent.length = 0;
      nextFailure = null;
    }
  };
}

/** First `token=` query value in a mail body (verification, reset and action links all carry one). */
export function tokenFromMail(message) {
  const match = message?.html?.match(/token=([\w.-]+)/);
  if (!match) throw new Error(`no token link in mail to ${message?.to}`);
  return match[1];
}

function createSocketFake() {
  const emitted = [];
  const disconnected = [];
  // Room changes the routes ask for: { op: "socketsJoin" | "socketsLeave", room, target }.
  const roomOps = [];
  const io = {
    to: (room) => ({
      emit: (event, payload) => emitted.push({ room, event, payload })
    }),
    emit: (event, payload) => emitted.push({ room: null, event, payload }),
    in: (room) => ({
      disconnectSockets: (close) => disconnected.push({ room, close }),
      socketsJoin: (target) =>
        roomOps.push({ op: "socketsJoin", room, target }),
      socketsLeave: (target) =>
        roomOps.push({ op: "socketsLeave", room, target })
    })
  };

  return {
    io,
    // A real Socket.IO server a test points the routes at; null sends them to the recording fake.
    live: null,
    emitted,
    disconnected,
    roomOps,
    reset() {
      this.live = null;
      emitted.length = 0;
      disconnected.length = 0;
      roomOps.length = 0;
    }
  };
}

// A Socket.IO server that fails to send: a test puts it in `socketFake.live`.
export const unreachable = {
  to: () => {
    throw new Error("Socket.IO is not reachable");
  }
};

export const mail = createMailFake();
export const socketFake = createSocketFake();
