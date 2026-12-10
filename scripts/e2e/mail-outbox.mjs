// Preload for the end-to-end backend: replaces nodemailer's transport with jsonTransport and
// writes every email as JSON to <E2E_OUT_DIR>/outbox, so verification and approval mails work
// without any SMTP server. Run with the backend folder as the working directory.
// Load with: node --import <file URL of this file> ...
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outbox = join(process.env.E2E_OUT_DIR ?? tmpdir(), "outbox");
mkdirSync(outbox, { recursive: true });

const nodemailer = createRequire(join(process.cwd(), "package.json"))(
  "nodemailer"
);
const originalCreateTransport = nodemailer.createTransport.bind(nodemailer);

nodemailer.createTransport = () => {
  const transport = originalCreateTransport({ jsonTransport: true });
  const originalSend = transport.sendMail.bind(transport);
  transport.sendMail = async (mail) => {
    const info = await originalSend(mail);
    const address = String(mail.to).replace(/[^a-z0-9@.]/gi, "_");
    const file = join(outbox, `${Date.now()}-${address}.json`);
    writeFileSync(file, info.message);
    const link = /href="([^"]+)"/.exec(String(mail.html ?? ""))?.[1];
    console.info(
      `[mail-outbox] "${mail.subject}" to ${mail.to} saved to ${file}${link ? `\n[mail-outbox] link: ${link}` : ""}`
    );
    return info;
  };
  return transport;
};
