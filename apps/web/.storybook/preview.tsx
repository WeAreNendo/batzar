import type { Preview } from "@storybook/react-vite";
import { withThemeByClassName } from "@storybook/addon-themes";
import "katex/dist/katex.min.css";
import "../src/styles/global.css";

const preview: Preview = {
  decorators: [
    withThemeByClassName({
      themes: {
        light: "",
        dark: "dark",
      },
      defaultTheme: "dark",
      parentSelector: "html",
    }),
  ],
  parameters: {
    layout: "padded",
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    viewport: {
      options: {
        mobile: { name: "Mobile (390×844)", styles: { width: "390px", height: "844px" } },
        tablet: { name: "Tablet (768×1024)", styles: { width: "768px", height: "1024px" } },
        desktop: { name: "Desktop (1280×800)", styles: { width: "1280px", height: "800px" } },
        wide: { name: "Wide (1440×900)", styles: { width: "1440px", height: "900px" } },
      },
    },
    a11y: {
      test: "todo",
    },
  },
};

export default preview;
