import mongoose from "mongoose";
import { CASE_INSENSITIVE } from "./collation.js";
// mongoose.plugin(logExecutionTime, {
//   loggerLevel: 'info'
// });

const profileSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true },
    currency: { type: Number, default: 0 },
    profilePicture: { type: String, default: "" },
    matchHistory: { type: Array, default: [] }, // { state: solo/win/lose (grey, green, red), totalPlayed: number, correctNumber: number, date: Date}'
    leaderboardStats: mongoose.Schema.Types.Mixed,
    // Match settlements already credited, newest last: a settlement run again skips these.
    settledKeys: { type: [String], default: [] },
    reports: { type: mongoose.Schema.Types.Mixed },
    // Latest Stripe checkout session ids credited to this profile, so a session pays once.
    stripeSessions: { type: [String], default: [] },
    powerups: {
      hintBoosts: { type: Number, default: 0 },
      addTimes: { type: Number, default: 0 },
      doublePoints: { type: Number, default: 0 }
    }
  },
  { timestamps: true }
);

profileSchema.index(
  { username: 1 },
  { unique: true, collation: CASE_INSENSITIVE, name: "username_ci" }
);

// A leaderboard filters and sorts on one stat path; the categories are not known up front.
profileSchema.index({ "leaderboardStats.$**": 1 });

const Profile = mongoose.model("Profile", profileSchema);

export default Profile;
