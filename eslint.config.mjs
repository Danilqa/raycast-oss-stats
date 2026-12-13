import js from "@eslint/js";
import raycastConfig from "@raycast/eslint-config";
import reactHooks from "eslint-plugin-react-hooks";
import unicorn from "eslint-plugin-unicorn";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const componentPropsName = {
  meta: {
    type: "suggestion",
    messages: { name: "Type the props of {{component}} as a named `{{expected}}` interface." },
    schema: [],
  },
  create(context) {
    const check = (name, fn) => {
      const annotation = fn.params[0]?.typeAnnotation?.typeAnnotation;
      if (name === undefined || !/^[A-Z]/.test(name) || annotation === undefined) return;
      const expected = `${name}Props`;
      const isExpected =
        annotation.type === "TSTypeReference" &&
        annotation.typeName.type === "Identifier" &&
        annotation.typeName.name === expected;
      if (!isExpected) {
        context.report({ node: annotation, messageId: "name", data: { component: name, expected } });
      }
    };
    return {
      FunctionDeclaration: (node) => check(node.id?.name, node),
      FunctionExpression: (node) => check(node.id?.name, node),
      VariableDeclarator: (node) => {
        if (node.id.type === "Identifier" && node.init?.type === "ArrowFunctionExpression") {
          check(node.id.name, node.init);
        }
      },
    };
  },
};

const MOST_LINES = 200;

const LEVEL_ORDER = "utils/ → preferences.ts → projects/ → stats/ → pages/ → the entry files";

const ENTRIES = "add-project|manage-projects|widgets";

const above = (folders, from = "(\\.\\./)+") => ({
  regex: `^${from}(${folders})(/|$)|^\\./\\.\\./|[^/.]/\\.\\./`,
  message: `A file imports only the levels before its own, by a path that never climbs back: ${LEVEL_ORDER}.`,
});

const NO_UI_IN_UTILS = {
  regex: "^(react|@raycast/.+)$",
  message: "utils/ knows no business, so it never imports React or Raycast.",
};

const ONLY_TESTS_IMPORT_MOCKS = {
  regex: "(^|/)mocks$",
  message: "Only *.test.ts files import mocks.",
};

const LEVELS = [
  { folder: "src/utils", patterns: [above(`preferences|projects|stats|pages|${ENTRIES}`), NO_UI_IN_UTILS] },
  { folder: "src/projects", patterns: [above(`stats|pages|${ENTRIES}`)] },
  { folder: "src/stats", patterns: [above(`pages|${ENTRIES}`)] },
  { folder: "src/pages", patterns: [above(ENTRIES)] },
];

const TEST_FILES = ["**/*.test.ts", "**/mocks.ts"];

const restrictImports = (files, ignores, patterns) => ({
  files,
  ignores,
  rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns }] },
});

// A later block replaces the options of an earlier one, so each lists them all.
const restrictLevel = ({ folder, patterns }) => [
  restrictImports([`${folder}/**`], TEST_FILES, [...patterns, ONLY_TESTS_IMPORT_MOCKS]),
  restrictImports(
    TEST_FILES.map((file) => `${folder}/${file}`),
    [],
    patterns,
  ),
];

export default defineConfig(
  globalIgnores(["dist/", "raycast-env.d.ts"]),
  { linterOptions: { noInlineConfig: true } },
  js.configs.recommended,
  ...raycastConfig,
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat["recommended-latest"]],
    rules: { "react-hooks/todo": "error", "react-hooks/invariant": "error" },
  },
  {
    plugins: { unicorn },
    rules: { "unicorn/filename-case": ["error", { case: "kebabCase" }] },
  },
  {
    files: ["**/*.{ts,tsx,mts}"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-check": false, "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true },
      ],
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "separate-type-imports" }],
      "@typescript-eslint/naming-convention": [
        "error",
        { selector: "typeLike", format: ["PascalCase"] },
        { selector: "interface", format: ["PascalCase"], custom: { regex: "^(Props$|I[A-Z])", match: false } },
      ],
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
      "@typescript-eslint/no-empty-object-type": ["error", { allowInterfaces: "with-single-extends" }],
      "@typescript-eslint/no-explicit-any": ["error", { ignoreRestArgs: false }],
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-import-type-side-effects": "error",
      // Raycast action handlers return their promise, which Raycast may wait on, so they are not wrapped in void.
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "no-restricted-syntax": [
        "error",
        { selector: "TSEnumDeclaration", message: "Enums are not allowed. Use a union of literal types." },
        { selector: "TSTypeLiteral", message: "Inline types are not allowed. Declare a named interface." },
      ],
    },
  },
  {
    files: ["**/*.tsx"],
    plugins: { "oss-stats": { rules: { "component-props-name": componentPropsName } } },
    rules: { "oss-stats/component-props-name": "error" },
  },
  {
    // "Move Up" pairs with "Move Down"; the rule reads "Up" as a preposition.
    files: ["src/pages/manage-projects.tsx"],
    rules: { "@raycast/prefer-title-case": ["warn", { extraFixedCaseWords: ["Up"] }] },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts"],
    rules: { "max-lines": ["error", { max: MOST_LINES, skipBlankLines: false, skipComments: false }] },
  },
  ...LEVELS.flatMap(restrictLevel),
  restrictImports(
    ["src/preferences.ts"],
    [],
    [above(`projects|stats|pages|${ENTRIES}`, "\\./"), ONLY_TESTS_IMPORT_MOCKS],
  ),
);
