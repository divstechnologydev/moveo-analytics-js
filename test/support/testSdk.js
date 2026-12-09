import { buildSdk } from "../../src/internal/buildSdk";
import { startTestServer } from "./testServer";

export const TOKEN = "test-token";

export const EVENTS_PATH = "/api/analytic/event";
export const LATENCY_PATH = "/api/prediction-latency";
export const predictPath = (modelId) => `/api/models/${modelId}/predict`;

/** What an Integrator passes to `track` for a tap on the button `id`. */
export const tap = (id) => ({
  semanticGroup: "checkout",
  id,
  type: "button",
  action: "tap",
  value: "Pay",
});

const toTearDown = [];

/**
 * Starts a server of its own and builds an SDK instance of its own that sends
 * everything to it. Both are torn down after the current test.
 *
 * Returns the SDK, the server and `logs`, the lines the SDK has logged.
 */
export async function startSdk() {
  const server = await startTestServer();
  toTearDown.push({ server });
  const logs = [];
  const sdk = buildSdk(TOKEN, {
    eventServiceUrl: server.url,
    dolphinUrl: server.url,
    log: (line) => logs.push(line),
  });
  toTearDown.push({ sdk });
  return { sdk, server, logs };
}

/** As `startSdk`, with logging turned on. */
export async function startLoggingSdk() {
  const started = await startSdk();
  started.sdk.setLogging(true);
  return started;
}

/** Real time passing, for asserting that something did not happen. */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

afterEach(async () => {
  for (const { sdk, server } of toTearDown.splice(0).reverse()) {
    if (sdk) {
      // flush() is the public way to cancel a pending flush timer.
      sdk.flush();
    } else {
      await server.close();
    }
  }
});
