import mongoose from "mongoose";
// mongoose.plugin(logExecutionTime, {
//   loggerLevel: 'info'
// });

const UserSchema = new mongoose.Schema({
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

// The leaderboard asks for the banned players on every request; few users are banned.
UserSchema.index(
  { gameBan: 1 },
  { partialFilterExpression: { gameBan: true } }
);

const User = mongoose.model("User", UserSchema);

export default User;
