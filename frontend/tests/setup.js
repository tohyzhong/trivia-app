import { vi } from "vitest";
import { configure } from "@testing-library/react";
import { provideGlobalGridOptions } from "ag-grid-community";

// Row animation finishes on a 400 ms timer. A test file can end sooner, and the
// timer then fires after jsdom is torn down ("window is not defined").
provideGlobalGridOptions({ animateRows: false });

// jsdom has no modal dialogs: opening one only marks it open.
if (globalThis.HTMLDialogElement) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
}

// Every module that reaches the server reads the address from `utils/api`, which refuses to load without one.
vi.stubEnv("VITE_API_URL", "http://api.test");

// Writes echo this readable CSRF cookie, as a browser that loaded the app holds it.
if (typeof document !== "undefined")
  document.cookie = "csrfToken=test-csrf-token";

// A screen that loads on demand can need more than the default second on a busy machine.
configure({ asyncUtilTimeout: 5000 });
