import React from "react";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubPhone } from "../utils/phone";

const grid = vi.hoisted(() => ({ props: null }));
vi.mock("ag-grid-react", () => ({
  AgGridReact: (props) => {
    grid.props = props;
    return null;
  }
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/components/game/subcomponents/CurrencyBar", () => ({
  default: () => null
}));
vi.mock("../../src/components/game/usePublicLobbies", () => ({
  usePublicLobbies: () => ({
    status: "ready",
    refresh: vi.fn(),
    rowData: [{ lobbyId: "L1", host: "host1", gameSettings: {} }]
  })
}));

import store from "../../src/redux/store";
import LobbyBrowser from "../../src/components/game/LobbyBrowser";

const gridProps = () => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <LobbyBrowser />
      </MemoryRouter>
    </Provider>
  );
  return grid.props;
};

afterEach(() => vi.unstubAllGlobals());

describe("the lobby grid's width", () => {
  it("keeps every column readable on a phone, scrolling instead of squashing", () => {
    stubPhone();
    const props = gridProps();

    // eight columns cannot share 390 px: each keeps at least a third of it
    expect(props.defaultColDef.minWidth).toBeGreaterThanOrEqual(128);
    expect(props.suppressColumnVirtualisation).toBe(true);
  });

  it("is left to share the space on a wide screen", () => {
    const props = gridProps();

    expect(props.defaultColDef).toBeUndefined();
    expect(props.suppressColumnVirtualisation).toBe(false);
  });
});
