import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "node_modules",
      ".next",
      "drizzle",
      "public",
      "tasarim",
      "playwright-report",
      "test-results*",
      "storage",
      "next-env.d.ts",
    ],
  },
  ...tseslint.configs.recommended,
  // `_` ile başlayan ad, bir alanın bilerek dışarıda bırakıldığını gösterir.
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_", argsIgnorePattern: "^_" }] } },
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": hooks, "@next/next": next },
    rules: {
      ...hooks.configs.recommended.rules,
      ...next.configs.recommended.rules,
      ...next.configs["core-web-vitals"].rules,
      // Görseller yüklenirken WebP'ye çevrilip küçültülür; next/image aynı işi ikinci kez yapardı.
      "@next/next/no-img-element": "off",
    },
  },
);
