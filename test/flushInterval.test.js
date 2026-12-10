import { EVENTS_PATH, startSdk, tap } from "./support/testSdk";

describe("setFlushInterval", () => {
  // The earlier value is 6000, so that an interval of 4999 wrongly accepted
  // would show as a flush arriving too early, and one of 60001 as none at all.
  test.each([4999, 60001])(
    "refuses %i and keeps the earlier value",
    async (refused) => {
      const { sdk, server, logs } = await startSdk();
      sdk.setLogging(true);
      sdk.setFlushInterval(6000);

      sdk.setFlushInterval(refused);
      expect(logs).toEqual(["Flush interval must be between 5000ms and 60000ms."]);

      sdk.setLogging(false);
      const startedAt = Date.now();
      sdk.start("checkout_screen");
      sdk.track("checkout_screen", tap("pay"));

      const [request] = await server.waitForRequests("POST", EVENTS_PATH, {
        timeoutMs: 8000,
      });
      expect(request.time - startedAt).toBeGreaterThanOrEqual(5900);
    },
    12000
  );

  test.each([5000, 60000])("accepts its limit of %i without a word", async (limit) => {
    const { sdk, logs } = await startSdk();
    sdk.setLogging(true);

    sdk.setFlushInterval(limit);

    expect(logs).toEqual([]);
  });
});
