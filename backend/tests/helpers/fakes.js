// Owned fakes for the two outside boundaries the routes call: outgoing mail and Socket.IO.

function createMailFake() {
  const sent = [];
  let nextFailure = null;

  return {
    sent,
    // The transport the shared mailer sends through (see utils/mail.js `setTransport`).
    transport: {
      async sendMail({ to, subject, text, html }) {
        if (nextFailure) {
          const failure = nextFailure;
          nextFailure = null;
          throw failure;
        }
        sent.push({ to, subject, text, html });
      }
    },
    // The mocked utils/email.js the question routes still send through until they use the shared mailer.
    send(to, subject, text, html) {
      return this.transport.sendMail({ to, subject, text, html });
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
  const userSocketMap = new Map();
  const io = {
    to: (room) => ({
      emit: (event, payload) => emitted.push({ room, event, payload })
    }),
    emit: (event, payload) => emitted.push({ room: null, event, payload }),
    in: (room) => ({
      disconnectSockets: (close) => disconnected.push({ room, close })
    })
  };

  return {
    io,
    emitted,
    disconnected,
    userSocketMap,
    reset() {
      emitted.length = 0;
      disconnected.length = 0;
      userSocketMap.clear();
    }
  };
}

export const mail = createMailFake();
export const socketFake = createSocketFake();
