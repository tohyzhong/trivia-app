import mongoose from "mongoose";
import { CASE_INSENSITIVE } from "./collation.js";
// mongoose.plugin(logExecutionTime, {
//   loggerLevel: 'info'
// });

const UserSchema = new mongoose.Schema({
  // Addresses are trimmed and lower-cased by the request schemas, not here: a schema setter would also
  // rewrite query filters, so an address stored in mixed case could no longer be matched.
  email: { type: String, required: true, unique: true },
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  previousPasswords: { type: Array, required: true, default: [] },
  verified: { type: Boolean, required: true, default: false },
  chatBan: { type: Boolean, required: true, default: false },
  gameBan: { type: Boolean, required: true, default: false },
  role: {
    type: String,
    enum: ["user", "admin", "superadmin"],
    required: true,
    default: "user"
  },
  // Raised to sign the account out everywhere: session cookies carry the value they were issued with.
  tokenVersion: { type: Number, default: 0 }
});

// These indexes only refuse look-alikes ("QAAdmin1" beside "qaadmin1"): lookups use the plain unique
// indexes above, because a query uses a collated index only when it names the same collation.
UserSchema.index(
  { username: 1 },
  { unique: true, collation: CASE_INSENSITIVE, name: "username_ci" }
);
UserSchema.index(
  { email: 1 },
  { unique: true, collation: CASE_INSENSITIVE, name: "email_ci" }
);

// The leaderboard asks for the banned players on every request; few users are banned.
UserSchema.index(
  { gameBan: 1 },
  { partialFilterExpression: { gameBan: true } }
);

const User = mongoose.model("User", UserSchema);

export default User;
