import { defineConfig } from "astro/config";
import vercel from "@astrojs/vercel";

export default defineConfig({
  site: "https://astro.ai.id",
  adapter: vercel(),
  devToolbar: { enabled: false },
  vite: {
    server: {
      fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.work/**", "**/*.sqlite*", "**/*.xlsx*", "**/*.csv"] },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: "three-core", test: /three[\\/]build[\\/]three\.core\.js$/ }],
          },
        },
      },
    },
  },
});
