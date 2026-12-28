import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        // Test against the SDK source, so the SDK does not have to be built first
        alias: { "@stbr/sss-token": fileURLToPath(new URL("../sdk/src/index.ts", import.meta.url)) },
    },
    test: {
        include: ["tests/**/*.test.ts"],
        globals: true,
        environment: "node",
    },
});
