// Local-only preload: blocks every outbound TCP connection that is not loopback,
// so a local backend or test run can never reach Gmail SMTP, Stripe or any other
// external service. Load with: node --import <file URL of this file> ...
import net from "node:net";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);
const originalConnect = net.Socket.prototype.connect;

net.Socket.prototype.connect = function guardedConnect(...args) {
  // net.connect passes a normalized [options, cb] array; direct callers pass (options|port, host?, cb?)
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options =
    first && typeof first === "object" ? first : { port: first, host: args[1] };
  const host = typeof options.host === "string" ? options.host : "localhost";
  if (!options.path && !LOOPBACK.has(host)) {
    const error = new Error(
      `offline-guard: blocked outbound connection to ${host}`
    );
    process.nextTick(() => this.destroy(error));
    return this;
  }
  return originalConnect.apply(this, args);
};

if (process.env.OFFLINE_GUARD_VERBOSE === "1") {
  console.info("[offline-guard] non-loopback outbound connections are blocked");
}
