import { loadMoveoOne } from "./support/publicSdk";
import { predictPath, startSdk } from "./support/testSdk";

const MODEL = "checkout-model";

async function startSdkWithSession() {
  const started = await startSdk();
  started.sdk.start("checkout_screen");
  return started;
}

/** Asks for a prediction that is never answered; says how it ended and when. */
async function predictUnanswered(sdk, server) {
  server.respondTo("POST", predictPath(MODEL), { hold: true });
  const askedAt = Date.now();
  const result = await sdk.predict(MODEL);
  return { result, waited: Date.now() - askedAt };
}

describe("setPredictTimeout", () => {
  test("a shorter timeout applies to the next predict, and the result states it", async () => {
    const { sdk, server } = await startSdkWithSession();

    sdk.setPredictTimeout(200);
    const { result, waited } = await predictUnanswered(sdk, server);

    expect(result).toEqual({
      success: false,
      status: "timeout",
      message: "Request timed out after 200ms",
    });
    expect(waited).toBeGreaterThanOrEqual(190);
    expect(waited).toBeLessThan(450); // well before the default of 500
  });

  test("a longer timeout lets a response through that the default would give up on", async () => {
    const { sdk, server } = await startSdkWithSession();
    server.respondTo("POST", predictPath(MODEL), {
      delayMs: 800,
      body: { prediction_probability: 0.82, prediction_binary: true },
    });

    sdk.setPredictTimeout(2000);

    expect((await sdk.predict(MODEL)).status).toBe("success");
  });

  test("a timeout set between two predicts applies to the second only", async () => {
    const { sdk, server } = await startSdkWithSession();

    const first = await predictUnanswered(sdk, server);
    sdk.setPredictTimeout(150);
    const second = await predictUnanswered(sdk, server);

    expect(first.result.message).toBe("Request timed out after 500ms");
    expect(second.result.message).toBe("Request timed out after 150ms");
    expect(second.waited).toBeLessThan(400);
  });

  test("is a method of MoveoOne, as Integrators construct it", async () => {
    const { MoveoOne, server } = await loadMoveoOne();
    const sdk = new MoveoOne("token-a");
    sdk.start("checkout_screen");

    sdk.setPredictTimeout(200);
    const { result } = await predictUnanswered(sdk, server);
    sdk.flush();

    expect(result.message).toBe("Request timed out after 200ms");
  });

  test.each([
    [99, 100],
    [0, 100],
    [-200, 100],
    [100, 100],
  ])("asked for %i ms, applies %i ms", async (requested, applied) => {
    const { sdk, server } = await startSdkWithSession();

    sdk.setPredictTimeout(requested);
    const { result, waited } = await predictUnanswered(sdk, server);

    expect(result.message).toBe(`Request timed out after ${applied}ms`);
    expect(waited).toBeGreaterThanOrEqual(applied - 10);
    expect(waited).toBeLessThan(400);
  });

  test("asked for 5000 ms applies 5000 ms, and asked for 5001 ms applies 5000 ms too", async () => {
    const atLimit = await startSdkWithSession();
    const pastLimit = await startSdkWithSession();

    atLimit.sdk.setPredictTimeout(5000);
    pastLimit.sdk.setPredictTimeout(5001);
    const outcomes = await Promise.all([
      predictUnanswered(atLimit.sdk, atLimit.server),
      predictUnanswered(pastLimit.sdk, pastLimit.server),
    ]);

    for (const { result, waited } of outcomes) {
      expect(result.message).toBe("Request timed out after 5000ms");
      expect(waited).toBeGreaterThanOrEqual(4990);
    }
  }, 10000);

  test.each([250.5, "250", "soon", null, undefined, NaN, Infinity, true, {}])(
    "ignores %p, which is not a whole number, and keeps the earlier value",
    async (notWhole) => {
      const { sdk, server } = await startSdkWithSession();
      sdk.setPredictTimeout(200);

      expect(() => sdk.setPredictTimeout(notWhole)).not.toThrow();

      const { result } = await predictUnanswered(sdk, server);
      expect(result.message).toBe("Request timed out after 200ms");
    }
  );

  test("ignores a value that is not a whole number when none was set, and keeps the default", async () => {
    const { sdk, server } = await startSdkWithSession();

    sdk.setPredictTimeout("250");

    const { result } = await predictUnanswered(sdk, server);
    expect(result.message).toBe("Request timed out after 500ms");
  });

  describe("with logging on", () => {
    async function startLoggingSdk() {
      const started = await startSdk();
      started.sdk.setLogging(true);
      return started;
    }

    test("logs the value now in effect and that it is an Option", async () => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setPredictTimeout(800);

      expect(logs).toEqual(["Predict timeout: 800ms (Option)"]);
    });

    test.each([
      [99, 100],
      [5001, 5000],
    ])("logs that %i was clamped to %i", async (requested, applied) => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setPredictTimeout(requested);

      expect(logs).toEqual([
        `Predict timeout: requested ${requested}, outside 100 to 5000, applied ${applied}`,
        `Predict timeout: ${applied}ms (Option)`,
      ]);
    });

    test.each([100, 5000])("logs no clamping for its limit of %i", async (limit) => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setPredictTimeout(limit);

      expect(logs).toEqual([`Predict timeout: ${limit}ms (Option)`]);
    });

    test.each([
      [250.5, "250.5"],
      ["250", '"250"'],
      [null, "null"],
      [undefined, "undefined"],
      [NaN, "NaN"],
    ])("logs that %p was ignored and what was kept", async (notWhole, shown) => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setPredictTimeout(notWhole);
      sdk.setPredictTimeout(300);
      sdk.setPredictTimeout(notWhole);

      expect(logs).toEqual([
        `Predict timeout: requested ${shown}, not a whole number, ignored, kept 500`,
        "Predict timeout: 500ms (default)",
        "Predict timeout: 300ms (Option)",
        `Predict timeout: requested ${shown}, not a whole number, ignored, kept 300`,
        "Predict timeout: 300ms (Option)",
      ]);
    });

    test("with logging left off, logs nothing", async () => {
      const { sdk, logs } = await startSdk();

      sdk.setPredictTimeout(99);
      sdk.setPredictTimeout("soon");
      sdk.setPredictTimeout(800);

      expect(logs).toEqual([]);
    });
  });
});
