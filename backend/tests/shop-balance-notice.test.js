import { beforeEach, describe, expect, it, vi } from "vitest";
import { buy, holding, post } from "./helpers/cosmetics.js";
import { socketFake } from "./helpers/fakes.js";
import {
  deliver,
  reversalEvent,
  sessionEvent,
  stripeSessionsApi
} from "./helpers/stripeWebhook.js";
import { createUser } from "./helpers/users.js";

// The reply reaches the tab that asked; the account's other tabs and devices hear it here.
const told = () =>
  socketFake.emitted
    .filter(({ event }) => event === "updateCurrency")
    .map(({ room, payload }) => [room, payload]);

beforeEach(() => socketFake.reset());

const powerup = (player) =>
  post(player, "buy-powerup", { powerupName: "Hint Boost" });

describe("the new balance, told to the account", () => {
  it.each([
    ["a cosmetic", (player) => buy(player, "doomscroll-ring"), 300],
    ["a power-up", powerup, 460]
  ])("follows the purchase of %s", async (_, purchase, left) => {
    const rich = await holding(500, 0);

    await purchase(rich);

    expect(told()).toEqual([[`user:${rich.username}`, left]]);
  });

  it.each([
    ["a cosmetic", (player) => buy(player, "doomscroll-ring")],
    ["a power-up", powerup]
  ])("is not sent for %s the coins do not reach", async (_, purchase) => {
    const poor = await holding(10, 0);

    await purchase(poor);

    expect(told()).toEqual([]);
  });

  const toppingUp = () =>
    createUser({ username: "topper", profile: { coins: { bought: 10 } } });

  // 149 cents buy 100 coins.
  it("follows a top-up once, however often it is delivered", async () => {
    const player = await toppingUp();
    const event = sessionEvent(player);

    await deliver(event);
    await deliver(event);

    expect(told()).toEqual([["user:topper", 110]]);
  });

  it("is not sent for a payment reversed before it arrived", async () => {
    const player = await toppingUp();
    vi.spyOn(stripeSessionsApi, "list").mockResolvedValue({ data: [] });
    const held = await deliver(reversalEvent("charge.refunded", "pi_held"));
    expect(held.status).toBe(200);
    socketFake.reset();

    await deliver(sessionEvent(player, { payment_intent: "pi_held" }));

    expect(told()).toEqual([]);
  });
});
