const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

/** Text safe to place in HTML content or a quoted attribute. */
export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

// Every template builds its HTML with `html`, which escapes each interpolated value. Only a `Markup`
// (the result of `html`, `join` or `withBreaks`) is inserted as it is, so user text cannot add tags.
export class Markup {
  constructor(value) {
    this.value = value;
  }
}

const render = (value) =>
  value instanceof Markup ? value.value : escapeHtml(value);

export const html = (strings, ...values) =>
  new Markup(
    strings.reduce(
      (out, part, i) =>
        out + part + (i < values.length ? render(values[i]) : ""),
      ""
    )
  );

export const join = (items, separator = "") =>
  new Markup(items.map(render).join(separator));

export const NOTHING = new Markup("");

/** Escaped text with line breaks kept. */
export const withBreaks = (text) =>
  new Markup(escapeHtml(text).replace(/\r?\n/g, "<br>"));

export const message = (subject, body) => ({ subject, html: body.value });
export const formatTime = (date = new Date()) =>
  date.toLocaleString(undefined, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  });
