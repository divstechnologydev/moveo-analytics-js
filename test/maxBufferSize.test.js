import { loadMoveoOne } from "./support/publicSdk";
import {
  EVENTS_PATH,
  inEffect,
  sleep,
  startLoggingSdk,
  startSdk,
  tap,
  requestsBesidesRemoteConfig,
} from "./support/testSdk";

/** Starts a session (its 1st event) and tracks until `count` events are buffered. */
function bufferEvents(sdk, count) {
  sdk.start("checkout_screen");
  for (let i = 1; i < count; i++) {
    sdk.track("checkout_screen", tap(`button_${i}`));
  }
}

/**
 * Shows that a flush is forced by exactly the `size`th buffered event: none
 * is sent with one event fewer, and the next event sends them all.
 */
async function expectFlushForcedAt(sdk, server, size) {
  bufferEvents(sdk, size - 1);
  await sleep(100);
  expect(requestsBesidesRemoteConfig(server)).toHaveLength(0);

  sdk.track("checkout_screen", tap("the_last"));

  const [request] = await server.waitForRequests("POST", EVENTS_PATH);
  expect(request.body.events).toHaveLength(size);
}

describe("setMaxBufferSize", () => {
  test.each([
    [20, 20],
    [9, 10],
    [0, 10],
    [-500, 10],
    [10, 10],
    [5000, 5000],
    [5001, 5000],
  ])("asked for %i events, forces a flush at %i", async (requested, applied) => {
    const { sdk, server } = await startSdk();

    sdk.setMaxBufferSize(requested);

    await expectFlushForcedAt(sdk, server, applied);
  });

  test("lowered below the number of events already buffered, forces a flush on the next tracked event", async () => {
    const { sdk, server } = await startSdk();
    bufferEvents(sdk, 30);

    sdk.setMaxBufferSize(10);
    await sleep(100);
    expect(requestsBesidesRemoteConfig(server)).toHaveLength(0); // lowering it sends nothing by itself

    sdk.track("checkout_screen", tap("the_next"));

    const [request] = await server.waitForRequests("POST", EVENTS_PATH);
    expect(request.body.events).toHaveLength(31);
  });

  test("raised while events are buffered, applies to the next buffer check", async () => {
    const { sdk, server } = await startSdk();
    sdk.setMaxBufferSize(10);
    bufferEvents(sdk, 9);

    sdk.setMaxBufferSize(12);
    sdk.track("checkout_screen", tap("the_10th"));
    sdk.track("checkout_screen", tap("the_11th"));
    await sleep(100);
    expect(requestsBesidesRemoteConfig(server)).toHaveLength(0);

    sdk.track("checkout_screen", tap("the_12th"));

    const [request] = await server.waitForRequests("POST", EVENTS_PATH);
    expect(request.body.events).toHaveLength(12);
  });

  test.each([20.5, "20", "many", null, undefined, NaN, Infinity, true, {}])(
    "ignores %p, which is not a whole number, and keeps the earlier value",
    async (notWhole) => {
      const { sdk, server } = await startSdk();
      sdk.setMaxBufferSize(15);

      expect(() => sdk.setMaxBufferSize(notWhole)).not.toThrow();

      await expectFlushForcedAt(sdk, server, 15);
    }
  );

  test("ignores a value that is not a whole number when none was set, and keeps the default", async () => {
    const { sdk, server } = await startSdk();

    sdk.setMaxBufferSize("20");

    await expectFlushForcedAt(sdk, server, 500);
  });

  test("is a method of MoveoOne, as Integrators construct it", async () => {
    const { MoveoOne, server } = await loadMoveoOne();
    const sdk = new MoveoOne("token-a");

    sdk.setMaxBufferSize(10);

    await expectFlushForcedAt(sdk, server, 10);
  });

  describe("with logging on", () => {
    test("logs each value in effect and where it comes from", async () => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setMaxBufferSize(50);

      expect(logs).toEqual([inEffect(0, "500ms (default)", "50 events (Option)")]);
    });

    test.each([
      [9, 10],
      [5001, 5000],
    ])("logs that %i was clamped to %i", async (requested, applied) => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setMaxBufferSize(requested);

      expect(logs).toEqual([
        `Max buffer size: requested ${requested}, outside 10 to 5000, applied ${applied}`,
        inEffect(0, "500ms (default)", `${applied} events (Option)`),
      ]);
    });

    test.each([10, 5000])("logs no clamping for its limit of %i", async (limit) => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setMaxBufferSize(limit);

      expect(logs).toEqual([inEffect(0, "500ms (default)", `${limit} events (Option)`)]);
    });

    test.each([
      [20.5, "20.5"],
      ["20", '"20"'],
      [null, "null"],
      [undefined, "undefined"],
      [NaN, "NaN"],
    ])("logs that %p was ignored and what was kept", async (notWhole, shown) => {
      const { sdk, logs } = await startLoggingSdk();

      sdk.setMaxBufferSize(notWhole);
      sdk.setMaxBufferSize(50);
      sdk.setMaxBufferSize(notWhole);

      expect(logs).toEqual([
        `Max buffer size: requested ${shown}, not a whole number, ignored, kept 500`,
        inEffect(0, "500ms (default)", "500 events (default)"),
        inEffect(0, "500ms (default)", "50 events (Option)"),
        `Max buffer size: requested ${shown}, not a whole number, ignored, kept 50`,
        inEffect(0, "500ms (default)", "50 events (Option)"),
      ]);
    });
  });

  test("with logging left off, logs nothing", async () => {
    const { sdk, logs } = await startSdk();

    sdk.setMaxBufferSize(9);
    sdk.setMaxBufferSize("many");
    sdk.setMaxBufferSize(50);

    expect(logs).toEqual([]);
  });
});
