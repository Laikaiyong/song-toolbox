import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "songtoolbox",
		domains: ["songtoolbox.vandycklai.com"],
		workersDev: false,
		compatibilityDate: "2026-12-01",
	},
});
