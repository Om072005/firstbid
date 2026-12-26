import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // An effect that returns a value hands it to React as a cleanup. scrollIntoView now returns a promise, which crashed the chat.
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.name=/^use(Layout)?Effect$/] > ArrowFunctionExpression[expression=true]",
        message: "Give the effect a body in braces, so it can't return a value by accident.",
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Third-party components, kept close to their source.
    "components/reactbits/**",
    // Video renders and their working files.
    "brag-output*/**",
  ]),
]);

export default eslintConfig;
