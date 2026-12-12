// Preload for the end-to-end backend: sends every mail through jsonTransport instead of SMTP and
// writes it as JSON to <E2E_OUT_DIR>/outbox, so verification and approval mails work without any
// SMTP server. It plugs into the backend's own mailer through `setTransport`. Run with the backend
// folder as the working directory.
// Load with: node --import <file URL of this file> ...
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

let sequence = 0;

const nodemailer = createRequire(join(process.cwd(), "package.json"))(
  "nodemailer"
);
const json = nodemailer.createTransport({ jsonTransport: true });
const { mailer } = await import(
  pathToFileURL(join(process.cwd(), "utils", "mail.js")).href
);

mailer.setTransport({
  async sendMail(mail) {
    const info = await json.sendMail(mail);
    // Resolved per mail, once the environment is loaded; the counter keeps names unique within a millisecond.
    const outbox = join(process.env.E2E_OUT_DIR ?? tmpdir(), "outbox");
    mkdirSync(outbox, { recursive: true });
    const address = String(mail.to).replace(/[^a-z0-9@.]/gi, "_");
    const file = join(outbox, `${Date.now()}-${++sequence}-${address}.json`);
    writeFileSync(file, info.message);
    const link = /href="([^"]+)"/.exec(String(mail.html ?? ""))?.[1];
    console.info(
      `[mail-outbox] "${mail.subject}" to ${mail.to} saved to ${file}${link ? `\n[mail-outbox] link: ${link}` : ""}`
    );
    return info;
  }
});
