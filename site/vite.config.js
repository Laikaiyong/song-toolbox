import { statSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [cloudflare()],
  define: { VIDEO_SIZE: statSync("public/media/walkthrough.mp4").size },
});
