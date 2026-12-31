import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "songtoolbox",
		domains: ["songtoolbox.vandycklai.com"],
		workersDev: false,
		compatibilityDate: "2026-12-01",
		entrypoint: "worker.js",
		assets: { runWorkerFirst: ["/media/walkthrough.mp4"] },
		env: { ASSETS: bindings.assets() },
	},
});
