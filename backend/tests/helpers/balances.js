// Stores and reads coin balances as they are in the database, past the schema: profiles written
// before the two balances hold only `currency`.
import Profile from "../../models/Profile.js";

export async function setBalances(username, balances) {
  await Profile.collection.updateOne(
    { username },
    { $unset: { coins: "", currency: "" } }
  );
  if (Object.keys(balances).length > 0)
    await Profile.collection.updateOne({ username }, { $set: balances });
}

export const balancesOf = async (username) =>
  Profile.collection.findOne(
    { username },
    { projection: { _id: 0, coins: 1, currency: 1 } }
  );
