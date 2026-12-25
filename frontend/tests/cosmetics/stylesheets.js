// jsdom applies no stylesheet, so tests of what a rule says read the files.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const SOURCE = path.join(__dirname, "../../src");

/** Every stylesheet of the app, without its comments. */
export const stylesheets = readdirSync(SOURCE, { recursive: true })
  .filter((file) => file.endsWith(".css"))
  .map((file) => ({
    name: path.basename(file),
    css: readFileSync(path.join(SOURCE, file), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      ""
    )
  }));

export const squashed = (text) => text.replace(/\s+/g, " ").trim();

export const rulesOf = (css) =>
  [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: squashed(selector),
    body
  }));

const cosmetic = stylesheets.filter(({ name }) => /^cosmetic/.test(name));

/** What the cosmetic stylesheets declare for exactly this selector. */
export const declarationsOf = (selector) =>
  Object.fromEntries(
    cosmetic
      .flatMap(({ css }) => rulesOf(css))
      .filter((rule) => rule.selector.split(", ").includes(selector))
      .flatMap(({ body }) => body.split(";"))
      .filter((line) => line.includes(":"))
      .map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon).trim(), squashed(line.slice(colon + 1))];
      })
  );
