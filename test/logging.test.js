import { buildSdk } from "../src/internal/buildSdk";
import { loadMoveoOne } from "./support/publicSdk";
import { EVENTS_PATH, TOKEN, startSdk } from "./support/testSdk";

describe("logging", () => {
  test("with logging on, the SDK's lines reach the function given at construction", async () => {
    const { sdk, logs } = await startSdk();
    sdk.setLogging(true);

    sdk.start("checkout_screen");

    expect(logs).toEqual(["start", "flush", "setting flush timeout"]);
  });

  test("with logging left off, the SDK logs nothing", async () => {
    const { sdk, server, logs } = await startSdk();

    sdk.start("checkout_screen");
    sdk.flush();
    await server.waitForRequests("POST", EVENTS_PATH);
    await server.quiet();

    expect(logs).toEqual([]);
  });

  test("setLogging(false) after setLogging(true) stops the SDK logging", async () => {
    const { sdk, logs } = await startSdk();
    sdk.setLogging(true);
    sdk.setLogging(false);

    sdk.start("checkout_screen");

    expect(logs).toEqual([]);
  });

  test.each([1, "yes", {}])("setLogging(%p) turns logging on, as any truthy value always has", async (truthy) => {
    const { sdk, logs } = await startSdk();
    sdk.setLogging(truthy);

    sdk.start("checkout_screen");

    expect(logs).toEqual(["start", "flush", "setting flush timeout"]);
  });

  test("setLogging, setFlushInterval and calculateLatency log nothing when they accept a value", async () => {
    const { sdk, logs } = await startSdk({ remoteConfig: { hold: true } });
    sdk.setLogging(true);
    sdk.start("checkout_screen");
    logs.length = 0;

    sdk.setLogging(true);
    sdk.setFlushInterval(7000);
    sdk.calculateLatency(false);
    sdk.calculateLatency(true);

    expect(logs).toEqual([]);
  });

  test("an SDK built with no function for its lines prints with console.log", () => {
    const printed = jest.spyOn(console, "log").mockImplementation(() => {});
    const sdk = buildSdk(TOKEN, {
      eventServiceUrl: "http://127.0.0.1:1",
      dolphinUrl: "http://127.0.0.1:1",
    });
    try {
      sdk.setLogging(true);
      sdk.setFlushInterval(1); // refused: logs, and touches no network

      expect(printed.mock.calls).toEqual([
        ["MoveoOne ->", "Flush interval must be between 5000ms and 60000ms."],
      ]);
    } finally {
      sdk.setLogging(false); // nothing the Remote Config fetch logs later is printed
      printed.mockRestore();
    }
  });

  test("an Integrator's instance prints with console.log, and only with logging on", async () => {
    const { MoveoOne } = await loadMoveoOne();
    const printed = jest.spyOn(console, "log").mockImplementation(() => {});
    const sdk = new MoveoOne(TOKEN);
    try {
      sdk.setFlushInterval(1);
      expect(printed).not.toHaveBeenCalled();

      sdk.setLogging(true);
      sdk.setFlushInterval(1);

      expect(printed.mock.calls).toEqual([
        ["MoveoOne ->", "Flush interval must be between 5000ms and 60000ms."],
      ]);
    } finally {
      sdk.setLogging(false); // nothing the Remote Config fetch logs later is printed
      printed.mockRestore();
    }
  });
});
