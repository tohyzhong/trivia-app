import { beforeEach, describe, expect, it, vi } from "vitest";
import { setCosmeticEffects } from "../../src/redux/displaySettingsSlice";

// A new page load: the store is built again from what the browser kept.
const loadStore = async () => {
  vi.resetModules();
  return (await import("../../src/redux/store.tsx")).default;
};

const chosen = (store) => store.getState().displaySettings.cosmeticEffects;
const onRoot = () => document.documentElement.dataset.cosmeticEffects;

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.cosmeticEffects;
});

describe("the viewer's cosmetic effects setting", () => {
  it("is full on a first visit and marked on the root element", async () => {
    const store = await loadStore();

    expect(chosen(store)).toBe("full");
    expect(onRoot()).toBe("full");
  });

  it.each(["calm", "off", "full"])("keeps %s over a reload", async (value) => {
    const first = await loadStore();
    first.dispatch(setCosmeticEffects(value));
    expect(onRoot()).toBe(value);
    delete document.documentElement.dataset.cosmeticEffects;

    const reloaded = await loadStore();

    expect(chosen(reloaded)).toBe(value);
    expect(onRoot()).toBe(value);
  });

  it("writes the root element only when the choice changes", async () => {
    const store = await loadStore();
    const writes = [];
    const observer = new MutationObserver((records) => writes.push(...records));
    observer.observe(document.documentElement, { attributes: true });

    store.dispatch({ type: "lobby/anything" });
    store.dispatch(setCosmeticEffects("full"));
    store.dispatch(setCosmeticEffects("calm"));
    store.dispatch({ type: "lobby/anything" });
    await Promise.resolve();
    observer.disconnect();

    expect(writes).toHaveLength(1);
  });

  it.each([
    "{bad",
    "null",
    '"calm"',
    "[]",
    "{}",
    '{"cosmeticEffects":"loud"}',
    '{"cosmeticEffects":1}',
    '{"cosmeticEffects":null}'
  ])("is full when the browser holds %s", async (stored) => {
    localStorage.setItem("displaySettings", stored);

    const store = await loadStore();

    expect(chosen(store)).toBe("full");
    expect(onRoot()).toBe("full");
  });
});
