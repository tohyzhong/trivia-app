import { describe, expect, it, vi } from "vitest";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail }) }
}));

// The suite replaces utils/email.js with a recording fake; these tests use the real module.
const loadSendEmail = async () =>
  (await vi.importActual("../utils/email.js")).default;

describe("sendEmail", () => {
  it("hands the message to the mail transport", async () => {
    sendMail.mockResolvedValueOnce({});
    const sendEmail = await loadSendEmail();

    await sendEmail("to@example.test", "Subject", "plain", "<p>html</p>");

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "to@example.test",
        subject: "Subject",
        text: "plain",
        html: "<p>html</p>"
      })
    );
  });

  it("throws 'Failed to send email' when the transport rejects", async () => {
    sendMail.mockRejectedValueOnce(new Error("smtp down"));
    const sendEmail = await loadSendEmail();

    await expect(
      sendEmail("to@example.test", "Subject", "", "<p>html</p>")
    ).rejects.toThrow("Failed to send email");
  });
});
