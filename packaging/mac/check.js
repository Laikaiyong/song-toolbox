const steps = [];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, test, seconds = 120) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(200)) { const found = test(); if (found) return found; }
  throw new Error(`${steps.join("; ")}; waited too long for: ${what}`);
};
const button = (text, root = document) => [...root.querySelectorAll("button, a")].find((b) => b.textContent.trim() === text && !b.disabled);
const press = async (text, root) => (await until(text, () => button(text, root))).click();
const big = () => document.querySelector('[aria-label="Big player"]');

steps.push(`secure page ${isSecureContext}`, `microphone api ${Boolean(navigator.mediaDevices)}`, `popovers ${"popover" in HTMLElement.prototype}`);
await until("songs", () => document.querySelector('main li'));
await press("Sing", document.querySelector("main"));
await press("Start and record");
await until("recording", () => button("Stop", big()));
const clock = () => Number(big().querySelector('[aria-label="Position"]').value);
const before = clock();
await pause(4000);
steps.push(`song moved ${(clock() - before).toFixed(1)} s in 4 s while recording`);
await press("Stop", big());
steps.push(await until("saved", () => big().querySelector('[role="status"]')?.textContent));
const [take] = await (await fetch("/api/recordings")).json();
const voice = await (await fetch(`/api/recordings/${take.id}/voice`)).arrayBuffer();
const loudest = new Int16Array(voice, 44).reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
steps.push(`take ${take.duration} s, loudest sample ${loudest}`);
big().querySelector('[aria-label="Make the player small"]').click();
location.hash = "/recordings";
await press("Listen");
await press("Save as a file");
await until("file saved", () => document.body.textContent.includes("Saved to your downloads."));
await pause(3000);
location.hash = "/songs";
await pause(1000);
return steps.join("\n");
