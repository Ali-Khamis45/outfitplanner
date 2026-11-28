// Port for browser tests that target a local app server.
const value = process.env.BROWSER_TEST_PORT ?? "3100";
if (!/^\d+$/.test(value) || Number(value) < 1024 || Number(value) > 65535) throw new Error("BROWSER_TEST_PORT must be a port from 1024 to 65535.");
export const browserPort = Number(value);
export const browserBase = `http://127.0.0.1:${browserPort}`;
