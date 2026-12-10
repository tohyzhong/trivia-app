import js from "@eslint/js";
import globals from "globals";
import nodePlugin from "eslint-plugin-n";
import security from "eslint-plugin-security";
// Files whose max-lines is still suppressed may not grow while suppressed: eslint-length-caps.json
// holds their current length (the ratchet check refuses a higher cap or a new file).
import suppressedLengths from "./eslint-length-caps.json" with { type: "json" };

export default [
  { linterOptions: { noInlineConfig: true } },

  {
    ignores: ["coverage/**", "node_modules/**"]
  },

  js.configs.recommended,
  nodePlugin.configs["flat/recommended-module"],
  security.configs.recommended,

  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.node
    },
    // The backend runs on Node 22 (CI and the deploy image); package.json has no engines field.
    settings: { node: { version: ">=22.0.0" } },
    rules: {
      "security/detect-object-injection": "off",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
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
    files: ["tests/**", "__mocks__/**", "eslint.config.mjs"],
    rules: { "n/no-unpublished-import": "off" }
  },

  {
    files: ["tests/**", "__mocks__/**"],
    languageOptions: { globals: { ...globals.vitest } }
  },

  {
    files: ["tests/**"],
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
  }))
];
