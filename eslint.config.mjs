import js from "@eslint/js";
import globals from "globals";

// Lints the root-level code: browser tests, repository scripts and the Playwright config.
// frontend/ and backend/ carry their own ESLint configs.
export default [
  { linterOptions: { noInlineConfig: true } },

  {
    ignores: [
      "backend/**",
      "frontend/**",
      "node_modules/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**"
    ]
  },

  js.configs.recommended,

  {
    files: ["tests/**", "scripts/**", "playwright.config.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.node
    },
    rules: {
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
    // callbacks of page.evaluate and addInitScript run in the browser
    files: ["tests/**", "scripts/ui-audit-page.mjs"],
    languageOptions: { globals: globals.browser }
  },

  {
    files: ["**/*.spec.js", "**/*.test.mjs"],
    // a test body is a list of cases, so it may run longer than production code
    rules: {
      "max-lines-per-function": [
        "error",
        { max: 150, skipComments: true, skipBlankLines: true }
      ]
    }
  }
];
