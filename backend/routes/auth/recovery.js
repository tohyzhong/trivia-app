// A forgotten password: the mailed link, its check and the new password.
import router from "./router.js";
import User from "../../models/User.js";
import { CASE_INSENSITIVE } from "../../models/collation.js";
import { mailer } from "../../utils/mail.js";
import { passwordReset } from "../../utils/mailTemplates.js";
import {
  LINK_USED,
  signBoundLink,
  userOfPasswordLink,
  verifyLink
} from "../../utils/links.js";
import { serverError } from "../../utils/http.js";
import { replacePassword } from "../../utils/password.js";
import { clearSession } from "../../utils/session.js";
import { schemas, validate } from "../../utils/validate.js";

// Forgot Password
router.post(
  "/forgotpassword",
  validate({ body: schemas.forgotPassword }),
  async (req, res) => {
    const { email } = req.body;
    try {
      // Mixed-case addresses stored before emails were lower-cased still match.
      const user = await User.findOne({ email: { $eq: email } }).collation(
        CASE_INSENSITIVE
      );
      // The same answer for every address, sent before any mail, so neither the body nor the timing tells which accounts exist.
      res.status(200).json({
        message: "If an account uses that address, a reset link was sent."
      });
      if (!user) return;

      const token = signBoundLink("reset", user, "10m");
      const link = `${process.env.FRONTEND_URL}/auth/forgotpassword#token=${token}`;
      // The mailer logs a mail it could not send; the page was already answered.
      await mailer.sendMail({
        to: user.email,
        ...passwordReset({ username: user.username, link })
      });
    } catch (err) {
      if (res.headersSent) console.error(err);
      else serverError(res, err);
    }
  }
);

// Verify Password Reset Token
router.post(
  "/verifyreset",
  validate({ body: schemas.linkToken }),
  async (req, res) => {
    try {
      const user = await userOfPasswordLink(
        verifyLink(req.body.token, "reset")
      );
      if (!user) return res.status(LINK_USED.status).json(LINK_USED.body);
      return res.status(200).json({ email: user.email });
    } catch {
      return res.status(400).json({ error: "Invalid or expired token" });
    }
  }
);

// Reset password
router.post(
  "/resetpassword",
  validate({ body: schemas.resetPassword }),
  async (req, res) => {
    const { token, password } = req.body;

    let claims;
    try {
      claims = verifyLink(token, "reset");
    } catch {
      return res.status(400).json({ error: "Invalid or expired token." });
    }

    try {
      const failure = await replacePassword(claims, password);
      if (failure) return res.status(failure.status).json(failure.body);
      clearSession(res);
      return res.status(200).json({ message: "Password reset successfully." });
    } catch (err) {
      return serverError(res, err);
    }
  }
);
