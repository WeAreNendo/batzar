import { fileURLToPath } from "node:url";
import type { StorybookConfig } from "@storybook/react-vite";
import tailwindcss from "@tailwindcss/vite";

const config: StorybookConfig = {
  stories: ["../src/stories/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y", "@storybook/addon-themes"],
  framework: "@storybook/react-vite",
  viteFinal(viteConfig) {
    const plugins = Array.isArray(viteConfig.plugins) ? viteConfig.plugins : [];
    const alias = new Map<string, string>();
    const rawAlias = viteConfig.resolve?.alias;
    if (rawAlias !== undefined && !Array.isArray(rawAlias)) {
      for (const [key, value] of Object.entries(rawAlias)) {
        if (typeof value === "string") {
          alias.set(key, value);
        }
      }
    }
    alias.set("@/", fileURLToPath(new URL("../src/", import.meta.url)));
    return {
      ...viteConfig,
      plugins: [...plugins, tailwindcss()],
      resolve: {
        ...viteConfig.resolve,
        alias: Object.fromEntries(alias),
      },
    };
  },
};

export default config;
