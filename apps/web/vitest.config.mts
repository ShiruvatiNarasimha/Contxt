import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) }

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      {
        // Pure logic (demo scripts, parsers, the proxy): fast, no DOM.
        resolve: { alias },
        test: { name: "unit", include: ["src/**/*.test.ts"], environment: "node" },
      },
      {
        // Client components, rendered with Testing Library in jsdom.
        resolve: { alias },
        test: {
          name: "components",
          include: ["src/**/*.test.tsx"],
          environment: "jsdom",
        },
      },
    ],
  },
})
