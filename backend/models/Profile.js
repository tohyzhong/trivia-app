import mongoose from "mongoose";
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

const Profile = mongoose.model("Profile", profileSchema);

export default Profile;
