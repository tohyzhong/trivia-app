import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";
import QuestionRequestRoutes from "../../src/components/questionrequest/QuestionRequestRoutes";

const answer = (id, name, tier = "common", aliases = []) => ({
  _id: id,
  name,
  aliases,
  tier
});
const cats = {
  _id: "p1",
  question: "Name a meme with a cat",
  approved: true,
  answerCount: 3,
  version: 0,
  answers: [
    answer("a1", "Grumpy Cat", "common", ["grumpycat", "grumpy kitty"]),
    answer("a2", "Nyan Cat", "uncommon"),
    answer("a3", "Keyboard Cat", "rare")
  ]
};
const dogs = { ...cats, _id: "p2", question: "Name a meme with a dog" };
const MARKUP = "<img src=x onerror=alert(1)>";

const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body
});

// What the server holds; each test changes it before the screen asks.
export const serverState = { suggestions: [], refusal: null, pages: 1 };

// The reply to a resolve: the row leaves the queue, an add answers with the new stamp.
const resolveReply = (body) => {
  serverState.suggestions = serverState.suggestions.filter(
    (row) => row.norm !== body.norm
  );
  const { name, tier } = body;
  return reply({
    message: body.action === "add" ? "Answer added." : "Dismissed.",
    answer: body.action === "add" ? answer("a9", name, tier) : undefined,
    ...(body.action === "add" && { version: 1 })
  });
};

const answerTo = (method, path, body) => {
  if (method === "GET" && path.includes("/suggestions")) {
    return reply({ suggestions: serverState.suggestions });
  }
  if (method === "GET") {
    const page = Number(
      new URL(path, "http://api.test").searchParams.get("page")
    );
    return reply({
      prompts: [cats, dogs],
      page,
      pages: serverState.pages,
      total: 2
    });
  }
  if (serverState.refusal) {
    return reply({ message: serverState.refusal }, 409);
  }
  if (path.endsWith("/resolve")) {
    return resolveReply(body);
  }
  if (method === "DELETE") return reply({ message: "Prompt deleted." });
  const prompt = {
    ...cats,
    ...body,
    version: (body.version ?? 0) + 1,
    answers: body.answers.map((a, i) => ({ _id: `n${i}`, ...a }))
  };
  return reply({ message: "Prompt saved.", prompt });
};

const writes = () =>
  global.fetch.mock.calls
    .filter(([, init]) => init.method !== "GET")
    .map(([url, init]) => [
      init.method,
      url.slice(url.indexOf("/api/")),
      init.body && JSON.parse(init.body)
    ]);
const toast = () => store.getState().error.errorMessage;
const settle = () => act(async () => {});

const show = async (page, at = "/prompts") => {
  // A data router, like the build has: the editor's dirty guard uses the router's blocker.
  const router = createMemoryRouter(
    [{ path: "*", element: page ?? <QuestionRequestRoutes /> }],
    { initialEntries: [at] }
  );
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  );
  await settle();
};
const click = async (name, scope = screen) => {
  fireEvent.click(scope.getByRole("button", { name }));
  await settle();
};
const openCats = async () => {
  await show();
  await click(/Name a meme with a cat/);
};
const field = (name) => screen.getByRole("textbox", { name });
const type = (element, value) =>
  fireEvent.change(element, { target: { value } });
const signInAs = (role) =>
  store.dispatch(setUser({ username: "staff1", verified: true, role }));

const start = () => {
  serverState.suggestions = [
    { norm: "garfield", sample: "Garfield", count: 7 },
    { norm: "markup", sample: MARKUP, count: 1 }
  ];
  serverState.refusal = null;
  serverState.pages = 1;
  global.fetch = vi.fn(async (url, init) =>
    answerTo(
      init.method,
      url.slice(url.indexOf("/api/")),
      init.body && JSON.parse(init.body)
    )
  );
  store.dispatch(clearError());
  signInAs("admin");
};

const stop = () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
};

export {
  answer,
  cats,
  dogs,
  MARKUP,
  reply,
  answerTo,
  writes,
  toast,
  settle,
  show,
  click,
  openCats,
  field,
  type,
  signInAs,
  start,
  stop
};
