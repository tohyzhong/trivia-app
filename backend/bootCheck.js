import dotenv from "dotenv";
import { enforceConfig } from "./config.js";

// Imported first by index.js: some modules read the environment when they load (the Stripe client,
// the allowed origins), so the check runs before them and names what is wrong instead of letting
// one of them fail with its own message.
dotenv.config();
enforceConfig();
