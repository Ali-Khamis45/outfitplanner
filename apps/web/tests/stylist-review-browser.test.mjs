import { browserBase, browserPort } from "./browser-config.mjs";
﻿// Owns an isolated server and browser; review reads and writes are intercepted.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), base = browserBase;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once("error", reject); probe.listen(browserPort, () => probe.close(resolve)); });
const tmp = await mkdtemp(path.join(os.tmpdir(), "stylist-review-test-"));
const artifacts = path.join(app, ".next-review-test-artifacts");
await mkdir(artifacts, { recursive: true });
let next, chrome, socket;
async function stop(child) { if (!child?.pid || child.exitCode !== null) return; if (process.platform === "win32") await new Promise(resolve => { const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); killer.once("exit", resolve); killer.once("error", resolve); }); else child.kill("SIGTERM"); }
try {
  next = spawn(process.execPath, [path.resolve(app, "../../node_modules/next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", String(browserPort)], { cwd: app, windowsHide: true, env: { ...process.env, NEXT_DIST_DIR: ".next-review-browser", NEXT_TELEMETRY_DISABLED: "1" }, stdio: "ignore" });
  let ready = false;
  for (let i = 0; i < 150; i++) { if (next.exitCode !== null) throw new Error("Review server exited"); try { if ((await fetch(base + "/dev/stylist-review", { signal: AbortSignal.timeout(1500) })).ok) { ready = true; break; } } catch {} await pause(300); }
  assert.ok(ready, "isolated review server starts");
  const binary = [process.env.CHROME_PATH, "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "/usr/bin/chromium"].filter(Boolean).find(existsSync); assert.ok(binary, "Chromium is required");
  chrome = spawn(binary, ["--headless", "--disable-extensions", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${tmp}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
  let port; for (let i = 0; i < 100; i++) { try { port = (await readFile(path.join(tmp, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; } catch { await pause(100); } } assert.ok(port);
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); socket = new WebSocket(tabs[0].webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0; const pending = new Map(), errors = [];
  socket.onmessage = event => { const message = JSON.parse(event.data); if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.text); if (message.id && pending.has(message.id)) { const [resolve, reject] = pending.get(message.id); pending.delete(message.id); if (message.error) reject(new Error(message.error.message)); else resolve(message.result); } };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, [resolve, reject]); socket.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async expression => { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
  const wait = async expression => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await pause(100); } throw new Error(`Timed out: ${expression}`); };
  const key = async value => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: value, text: value.length === 1 ? value : undefined }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: value }); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    const originalFetch = window.fetch.bind(window);
    const rows = [
      { scenario_id: 'ar-one', attempt: 1, language: 'arz', request: 'رايح القهوة', reason: 'تيشيرت كحلي وبنطلون زيتي، مريح للقهوة.', items: [{ id: 'top', type: 't-shirt', name: 'tee', colors: [{ name: 'navy', hex: '#1f2a44' }], formality: 2 }] },
      { scenario_id: 'ar-two', attempt: 1, language: 'arz', request: 'رايح الشغل', reason: 'لبس مريح للشغل.', items: [] },
      { scenario_id: 'ar-three', attempt: 1, language: 'arz', request: 'عندي فرح', reason: 'ده مناسب للفرح.', items: [] },
      { scenario_id: 'en-one', attempt: 1, language: 'en', request: 'Coffee', reason: 'A coffee look.', items: [] }
    ];
    window.__review = { run_id: 'test-run', model: 'test', prompt_version: 'test', rows, drafts: [{ scenario_id: 'ar-one', attempt: 1, rating: 3, rewrite: 'صياغة مقترحة', issue: 'stiff' }, { scenario_id: 'ar-two', attempt: 1, rating: 2, rewrite: 'اقتراح تاني', issue: 'awkward' }, { scenario_id: 'en-one', attempt: 1, rating: 4, rewrite: 'Suggested wording', issue: 'stiff' }], ratings: [{ scenario_id: 'ar-three', attempt: 1, rating: 3, better_wording: '' }] };
    window.fetch = (url, options) => { if (!String(url).startsWith('/api/stylist/review')) return originalFetch(url, options); if (options?.method === 'POST') { const r = JSON.parse(options.body); window.__saveCount = (window.__saveCount ?? 0) + 1; window.__review.ratings = [...window.__review.ratings.filter(x => x.scenario_id !== r.scenario_id || x.attempt !== r.attempt), r]; window.__lastSave = r; return Promise.resolve(new Response(JSON.stringify(r), { status: 200, headers: { 'Content-Type': 'application/json' } })); } return Promise.resolve(new Response(JSON.stringify(window.__review), { status: 200, headers: { 'Content-Type': 'application/json' } })); };
  ` });
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: base + "/dev/stylist-review" }); await wait("document.querySelectorAll('article').length === 2");
  assert.ok(await evaluate("document.body.innerText.includes('1 / 4')"));
  assert.equal(await evaluate("document.querySelector('article textarea').dir"), "rtl");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('article [dir=auto]')).direction"), "rtl");
  assert.equal(await evaluate("document.querySelector('article [title=navy]').style.backgroundColor"), "rgb(31, 42, 68)");
  const screenshot = await send("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(artifacts, "review-desktop.png"), Buffer.from(screenshot.data, "base64"));
  assert.ok(await evaluate("document.querySelector('article').innerText.includes('Claude’s draft: 3') && document.querySelector('article').innerText.includes('NOT SAVED')"));
  assert.equal(await evaluate("document.querySelectorAll('article button[aria-pressed=true]').length"), 0);
  await key("Enter");
  await wait("window.__lastSave?.scenario_id === 'ar-one' && window.__lastSave?.rating === 3 && window.__lastSave?.better_wording === 'صياغة مقترحة' && window.__lastSave?.accepted_from_draft === true && document.body.innerText.includes('2 / 4')");
  await wait("document.activeElement.id === 'review-ar-two--1'");
  assert.equal(await evaluate("document.querySelector('#review-ar-one--1 [role=status]').innerText"), "✓ Saved");
  await key("k"); await wait("document.activeElement.id === 'review-ar-one--1'"); await key("Enter"); await pause(100); assert.equal(await evaluate("window.__saveCount"), 1, "unchanged saved draft keeps its provenance"); await key("j"); await wait("document.activeElement.id === 'review-ar-two--1'");
  await key("5"); await wait("document.querySelector('#review-ar-two--1 button[aria-label=\"Rate 5 out of 5\"]').getAttribute('aria-pressed') === 'true'"); await pause(100);
  await key("Enter"); await wait("window.__lastSave?.scenario_id === 'ar-two' && window.__lastSave?.rating === 5 && window.__lastSave?.better_wording === 'اقتراح تاني' && window.__lastSave?.accepted_from_draft === false && document.body.innerText.includes('3 / 4')");
  await wait("document.querySelectorAll('article').length === 0");
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'English only').click()"); await wait("document.querySelectorAll('article').length === 1 && document.querySelector('article').id === 'review-en-one--1'");
  await evaluate(`(() => { const el = document.querySelector('#review-en-one--1 textarea'); el.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'My own wording'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await key("Enter"); await wait("window.__lastSave?.scenario_id === 'en-one' && window.__lastSave?.rating === 4 && window.__lastSave?.better_wording === 'My own wording' && window.__lastSave?.accepted_from_draft === false && document.body.innerText.includes('4 / 4')");
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'All').click()"); await wait("document.querySelectorAll('article').length === 4");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, "mobile layout does not overflow");
  const mobile = await send("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(artifacts, "review-mobile.png"), Buffer.from(mobile.data, "base64"));
  assert.deepEqual(errors, []); console.log("PASS review filters, colour chips, Arabic layout, keyboard rating/save/navigation, progress, saved confirmation and mobile layout");
} finally {
  socket?.close(); await stop(chrome); await stop(next);
  if (path.dirname(path.resolve(tmp)) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith("stylist-review-test-")) await rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
