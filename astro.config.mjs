import { defineConfig } from "astro/config";
import vercel from "@astrojs/vercel";

export default defineConfig({
  site: "https://astro.ai.id",
  // A Radar scan reads many sources in one request.
  adapter: vercel({ maxDuration: 300 }),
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
