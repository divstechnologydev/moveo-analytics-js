import { PRODUCTION_ENVIRONMENT } from "../src/internal/MoveoOneCore";
import { loadMoveoOne } from "./support/publicSdk";
import { EVENTS_PATH, LATENCY_PATH, predictPath } from "./support/testSdk";
import { startTestServer } from "./support/testServer";

const NOT_A_TOKEN = ["", "   ", undefined, null, 42, {}, ["token"]];

describe("MoveoOne, as Integrators construct it", () => {
  test("getInstance returns the same shared instance every time", async () => {
    const { MoveoOne } = await loadMoveoOne();

    const first = MoveoOne.getInstance("token-a");

    expect(first).toBeInstanceOf(MoveoOne);
    expect(MoveoOne.getInstance("token-a")).toBe(first);
    expect(MoveoOne.getInstance("token-b")).toBe(first);
    expect(MoveoOne.getInstance()).toBe(first);
    expect(first.getToken()).toBe("token-a");
    expect(MoveoOne.instance).toBe(first);
  });

  test("the shared instance of one test is not visible to the next", async () => {
    const { MoveoOne } = await loadMoveoOne();

    expect(MoveoOne.instance).toBeNull();
    expect(MoveoOne.getInstance("token-c").getToken()).toBe("token-c");
  });

  test("the constructor builds a separate instance each time", async () => {
    const { MoveoOne } = await loadMoveoOne();

    const shared = MoveoOne.getInstance("token-a");
    const own = new MoveoOne("token-b");

    expect(own).toBeInstanceOf(MoveoOne);
    expect(own).not.toBe(shared);
    expect(own.getToken()).toBe("token-b");
    expect(shared.getToken()).toBe("token-a");
  });

  test.each(NOT_A_TOKEN)("getInstance throws for the token %p", async (token) => {
    const { MoveoOne } = await loadMoveoOne();

    expect(() => MoveoOne.getInstance(token)).toThrow("Invalid token provided");
    expect(MoveoOne.instance).toBeNull();
  });

  test.each(NOT_A_TOKEN)("the constructor throws for the token %p", async (token) => {
    const { MoveoOne } = await loadMoveoOne();

    expect(() => new MoveoOne(token)).toThrow("Invalid token provided");
  });

  test("an instance starts in the state it did in 1.0.7", async () => {
    const { MoveoOne } = await loadMoveoOne();
    const sdk = new MoveoOne("token-a");

    expect(sdk.getToken()).toBe("token-a");
    expect(sdk.isStarted()).toBe(false);
    expect(sdk.getContext()).toBe("");
    expect(sdk.isCustomFlush()).toBe(false);
    expect(sdk.customFlush()).toEqual([]);
  });

  test("every member of 1.0.7 is still there", async () => {
    const { MoveoOne } = await loadMoveoOne();
    const sdk = new MoveoOne("token-a");

    for (const member of [
      // documented
      "initialize",
      "getToken",
      "setLogging",
      "setFlushInterval",
      "isCustomFlush",
      "calculateLatency",
      "start",
      "track",
      "tick",
      "updateSessionMetadata",
      "updateAdditionalMetadata",
      "flush",
      "customFlush",
      "isStarted",
      "getContext",
      "predict",
      // helpers the README does not mention, which stay callable
      "trackInternal",
      "tickInternal",
      "flushOrRecord",
      "addEventToBuffer",
      "sendDataToServer",
      "setFlushTimeout",
      "clearFlushTimeout",
      "verifyContext",
      "verifyProps",
      "log",
      "prepareProperties",
      "sendLatencyData",
      "generateUUID",
    ]) {
      expect(typeof sdk[member]).toBe("function");
    }
    expect(typeof MoveoOne.getInstance).toBe("function");
  });
});

describe("where an Integrator's instance sends its requests", () => {
  test("the addresses Integrators get are the production ones, and cannot be reassigned", () => {
    expect(PRODUCTION_ENVIRONMENT.eventServiceUrl).toBe("https://api.moveo.one");
    expect(PRODUCTION_ENVIRONMENT.dolphinUrl).toBe(
      "https://dolphin-prod-229920351162.europe-west1.run.app"
    );
    expect(Object.isFrozen(PRODUCTION_ENVIRONMENT)).toBe(true);
  });

  test("events go to the Event Service, and predictions and latency reports to Dolphin, at the paths of 1.0.7", async () => {
    const { MoveoOne, server } = await loadMoveoOne();
    const sdk = MoveoOne.getInstance("token-a");

    sdk.start("checkout_screen");
    await sdk.predict("checkout-model");
    sdk.flush();

    await server.waitForRequests("POST", LATENCY_PATH);
    const [events] = await server.waitForRequests("POST", EVENTS_PATH);
    const [prediction] = server.requestsTo("POST", predictPath("checkout-model"));
    expect(server.requests).toHaveLength(3);
    expect(events.authorization).toBe("token-a");
    expect(prediction.authorization).toBe("token-a");
  });

  test.each(["getInstance", "the constructor"])(
    "%s takes no address: anything passed after the token is ignored",
    async (way) => {
      const { MoveoOne, server } = await loadMoveoOne();
      const elsewhere = await startTestServer();
      try {
        const addresses = {
          eventServiceUrl: elsewhere.url,
          dolphinUrl: elsewhere.url,
          environment: { eventServiceUrl: elsewhere.url, dolphinUrl: elsewhere.url },
        };
        const sdk =
          way === "getInstance"
            ? MoveoOne.getInstance("token-a", addresses, addresses)
            : new MoveoOne("token-a", addresses, addresses);

        sdk.start("checkout_screen");
        await sdk.predict("checkout-model");
        sdk.flush();

        await server.waitForRequests("POST", LATENCY_PATH);
        await server.waitForRequests("POST", EVENTS_PATH);
        expect(server.requests).toHaveLength(3);
        expect(elsewhere.requests).toHaveLength(0);
      } finally {
        await elsewhere.close();
      }
    }
  );
});
