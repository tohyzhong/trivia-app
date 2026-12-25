import React from "react";
import { vi } from "vitest";
import { Route, Routes } from "react-router-dom";
import { screen, fireEvent, act } from "@testing-library/react";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import MemeEditor from "../../src/components/questionrequest/admin/MemeEditor";
import {
  json,
  renderWithProviders,
  signInAdmin
} from "./adminDashboardHarness";

export const grumpy = {
  _id: "1",
  __v: 0,
  name: "Grumpy Cat",
  aliases: ["grumpy kitty", "tardar sauce"],
  description: "A real cat whose permanent frown made her famous in 2012.",
  approved: true
};
export const rickroll = {
  ...grumpy,
  _id: "2",
  name: "Rickroll",
  aliases: ["rick"]
};

export const listOf = (memes, page = 1, pages = 1, total = memes.length) =>
  json({ memes, page, pages, total });

/** The requests made so far as `[method, path, body]`. */
export const sent = () =>
  global.fetch.mock.calls.map(([url, init]) => [
    init.method,
    url.split("/api/")[1],
    init.body && JSON.parse(init.body)
  ]);
export const toast = () => store.getState().error;
export const click = async (name) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(async () => {});
};
export const type = async (label, value) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await act(async () => {});
};

/** The editor on a list that the server answers with `replies`, one per request. */
export const openEditor = async (...replies) => {
  replies.forEach((reply) => global.fetch.mockResolvedValueOnce(reply));
  renderWithProviders(
    <Routes>
      <Route path="/" element={<MemeEditor />} />
      <Route
        path="/question-request/admin-dashboard"
        element={<p>The dashboard</p>}
      />
    </Routes>
  );
  await act(async () => {});
};

export const freshStaffSession = () => {
  signInAdmin();
  global.fetch = vi.fn();
  store.dispatch(clearError());
};
