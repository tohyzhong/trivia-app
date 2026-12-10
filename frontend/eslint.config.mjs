import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import unusedImportsPlugin from "eslint-plugin-unused-imports";
import prettierConfig from "eslint-config-prettier";
// Files whose max-lines is still suppressed may not grow while suppressed: eslint-length-caps.json
// holds their current length (the ratchet check refuses a higher cap or a new file).
import suppressedLengths from "./eslint-length-caps.json" with { type: "json" };

const { rules: hooksRules } = reactHooks.configs.flat.recommended;
// React Compiler rules start at warn so they report without blocking; rules-of-hooks stays an error.
const hooksRuleLevels = Object.fromEntries(
  Object.keys(hooksRules).map((name) => [
    name,
    name === "react-hooks/rules-of-hooks" ? "error" : "warn"
  ])
);

export default tseslint.config(
  { linterOptions: { noInlineConfig: true } },

  {
    ignores: ["dist/**", "coverage/**", "node_modules/**"]
  },

  {
    files: ["**/*.{js,jsx,mjs,ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite
    ],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node }
    },
    plugins: { "unused-imports": unusedImportsPlugin },
    rules: {
      ...hooksRuleLevels,
      // the unused-imports plugin owns unused variable reporting
      "@typescript-eslint/no-unused-vars": "off",
      "unused-imports/no-unused-imports": "warn",
      "unused-imports/no-unused-vars": [
        "warn",
        {
          vars: "all",
          varsIgnorePattern: "^_",
          args: "after-used",
          argsIgnorePattern: "^_"
        }
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      complexity: ["error", 10],
      "max-lines": ["error", 400],
      "max-lines-per-function": [
        "error",
        { max: 80, skipComments: true, skipBlankLines: true }
      ],
      "max-depth": ["error", 3],
      "max-params": ["error", 5]
    }
  },

  {
    files: ["tests/**"],
    languageOptions: { globals: { ...globals.vitest } },
    // a test body is a list of cases, so it may run longer than production code
    rules: {
      "max-lines-per-function": [
        "error",
        { max: 150, skipComments: true, skipBlankLines: true }
      ]
    }
  },
  ...Object.entries(suppressedLengths).map(([file, max]) => ({
    files: [file],
    rules: { "max-lines": ["error", { max }] }
  })),

  prettierConfig
);
