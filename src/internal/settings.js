/**
 * The one place an SDK instance holds what decides its behaviour: the Token,
 * the Options the Integrator set in code, whether Remote Config is on, and
 * the Remote Config fetched for that Token. For each setting the value in
 * effect is the Remote Config value if set, otherwise the Option if set,
 * otherwise the built-in default.
 */

/**
 * Each setting: its built-in default, the name of its field in a Remote
 * Config response and, for a number, its allowed range. This is the one place
 * the ranges are fixed, for Options and received values alike; nothing read
 * at run time can widen them. They must agree with the ranges fixed in the UI
 * API and in the other SDKs. The one exception is the flush interval set in
 * code: `setFlushInterval` keeps the narrower range it always had, below.
 */
const SETTINGS = Object.freeze({
  predictTimeoutMs: Object.freeze({
    label: "Predict timeout",
    remoteField: "predict_timeout_ms",
    unit: "ms",
    min: 100,
    max: 5000,
    builtIn: 500,
  }),
  maxBufferSize: Object.freeze({
    label: "Max buffer size",
    remoteField: "max_buffer_size",
    unit: " events", // shown right after the number,
    min: 10,
    max: 5000,
    builtIn: 500,
  }),
  // The range is the one a received value is clamped to. `setFlushInterval`
  // predates Remote Config and keeps its own, narrower one, below.
  flushIntervalMs: Object.freeze({
    label: "Flush interval",
    remoteField: "flush_interval_ms",
    unit: "ms",
    min: 1000,
    max: 300000,
    builtIn: 10 * 1000,
  }),
  loggingEnabled: Object.freeze({
    label: "Logging",
    remoteField: "logging_enabled",
    builtIn: false,
  }),
  latencyTrackingEnabled: Object.freeze({
    label: "Latency tracking",
    remoteField: "latency_tracking_enabled",
    builtIn: true,
  }),
});

/** What `setFlushInterval` accepts; anything else it refuses, unclamped. */
const FLUSH_INTERVAL_OPTION_MS = Object.freeze({ min: 5000, max: 60000 });

const isOnOff = (name) => typeof SETTINGS[name].builtIn === "boolean";

/**
 * Brings a requested value of a numeric setting into its allowed range.
 *
 * @returns {{ outcome: "accepted" | "clamped" | "ignored", value?: number }}
 *   `ignored` for anything that is not a whole number, and then no value
 */
export function toAllowedValue(name, requested) {
  const { min, max } = SETTINGS[name];
  if (!Number.isInteger(requested)) {
    return { outcome: "ignored" };
  }
  if (requested < min) {
    return { outcome: "clamped", value: min };
  }
  if (requested > max) {
    return { outcome: "clamped", value: max };
  }
  return { outcome: "accepted", value: requested };
}

/**
 * The Remote Config held in a response body of the Event Service, or null
 * when the body is not a JSON object. Each number is clamped to its range; a
 * value of the wrong type (a number that is not whole, anything but true or
 * false for an on/off setting) is left out, as if it had not been set, and
 * unknown fields are ignored.
 */
export function remoteConfigFrom(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const remoteConfig = {
    version: Number.isInteger(body.version) && body.version > 0 ? body.version : 0,
  };
  for (const name of Object.keys(SETTINGS)) {
    const received = body[SETTINGS[name].remoteField];
    if (isOnOff(name)) {
      if (typeof received === "boolean") {
        remoteConfig[name] = received;
      }
    } else {
      const { outcome, value } = toAllowedValue(name, received);
      if (outcome !== "ignored") {
        remoteConfig[name] = value;
      }
    }
  }
  return Object.freeze(remoteConfig);
}

/**
 * Whether the second argument given when creating an instance or to
 * `initialize` leaves Remote Config on. Only `{ remoteConfigEnabled: false }`
 * turns it off: a missing argument, one that is not an object, a missing key
 * and any value but the boolean false all mean on. Never throws.
 */
export function remoteConfigEnabledIn(options) {
  return options?.remoteConfigEnabled !== false;
}

/**
 * The Remote Config is held in memory only, belongs to the Token held with
 * it, and is dropped when the Token changes or Remote Config is turned off.
 * While Remote Config is off none is held, so only Options and defaults
 * apply and the version is 0.
 *
 * @param {string} token
 * @param {boolean} remoteConfigEnabled - false when the Integrator turned
 *   Remote Config off
 * @param {(line: string) => void} log - receives a line whenever a requested
 *   value is not used as given, and whenever the values in effect may have
 *   changed; the caller decides whether it is printed
 */
export function createSettings(token, remoteConfigEnabled, log) {
  const options = {};
  let remoteConfig = null;

  const has = (holder, name) =>
    holder !== null && Object.prototype.hasOwnProperty.call(holder, name);

  /** The value in effect for one setting, and where it comes from. */
  const inEffect = (name) => {
    if (has(remoteConfig, name)) {
      return { value: remoteConfig[name], source: "Remote Config" };
    }
    if (has(options, name)) {
      return { value: options[name], source: "Option" };
    }
    return { value: SETTINGS[name].builtIn, source: "default" };
  };

  /** 0 until a Remote Config has been fetched for the current Token. */
  const remoteConfigVersion = () => (remoteConfig ? remoteConfig.version : 0);

  const logValuesInEffect = () => {
    const values = Object.keys(SETTINGS).map((name) => {
      const { label, unit } = SETTINGS[name];
      const { value, source } = inEffect(name);
      const shown = isOnOff(name) ? (value ? "on" : "off") : `${value}${unit}`;
      return `${label}: ${shown} (${source}).`;
    });
    log([`Remote Config version ${remoteConfigVersion()}.`, ...values].join(" "));
  };

  return {
    /** The Token sent on every request, and the one the Remote Config belongs to. */
    token: () => token,

    /**
     * Takes the Token of an `initialize` call and whether that call leaves
     * Remote Config on. A Remote Config held for another Token, or held when
     * Remote Config is turned off, is dropped in the same step.
     */
    initialize(newToken, newRemoteConfigEnabled) {
      const tokenChanged = newToken !== token;
      token = newToken;
      remoteConfigEnabled = newRemoteConfigEnabled;
      if (remoteConfig && (tokenChanged || !remoteConfigEnabled)) {
        remoteConfig = null;
        log(
          remoteConfigEnabled
            ? "Remote Config dropped: the Token has changed."
            : "Remote Config dropped: it has been turned off."
        );
        logValuesInEffect();
      }
    },

    /** False while the Integrator has Remote Config turned off. */
    remoteConfigEnabled: () => remoteConfigEnabled,

    /** Whether a Remote Config has been fetched for the current Token. */
    hasRemoteConfig: () => remoteConfig !== null,

    /**
     * Replaces the Remote Config as a whole with one made by
     * `remoteConfigFrom`, fetched with the current Token.
     */
    setRemoteConfig(received) {
      remoteConfig = received;
      log(`Remote Config version ${received.version} received.`);
      logValuesInEffect();
    },

    /**
     * Sets the Option for the predict timeout or the max buffer size. A value
     * outside the allowed range is clamped to the nearest limit; one that is
     * not a whole number is ignored and the Option keeps what it had. Never
     * throws.
     */
    setOption(name, requested) {
      const { label, min, max, builtIn } = SETTINGS[name];
      const { outcome, value } = toAllowedValue(name, requested);
      if (outcome === "ignored") {
        log(
          `${label}: requested ${describeRequested(requested)}, not a whole number, ` +
            `ignored, kept ${has(options, name) ? options[name] : builtIn}`
        );
      } else {
        if (outcome === "clamped") {
          log(
            `${label}: requested ${requested}, outside ${min} to ${max}, ` +
              `applied ${value}`
          );
        }
        options[name] = value;
      }
      logValuesInEffect();
    },

    /**
     * Sets the flush interval Option as `setFlushInterval` always has: a value
     * outside 5000 to 60000 ms is refused, not clamped, and nothing is logged
     * for one that is accepted.
     */
    setFlushInterval(intervalMs) {
      const { min, max } = FLUSH_INTERVAL_OPTION_MS;
      if (intervalMs < min || intervalMs > max) {
        log(`Flush interval must be between ${min}ms and ${max}ms.`);
      } else {
        options.flushIntervalMs = intervalMs;
      }
    },

    /**
     * Sets the logging Option to whether `enabled` is truthy, which is how
     * `setLogging` has always read its argument. Logs nothing.
     */
    setLogging(enabled) {
      options.loggingEnabled = Boolean(enabled);
    },

    /** Sets the latency tracking Option, for `calculateLatency`. Logs nothing. */
    setLatencyTracking(enabled) {
      options.latencyTrackingEnabled = enabled;
    },

    /**
     * What one `predict` call uses, as it stands at this moment: the Token,
     * the time limit of the prediction request in milliseconds, and the
     * version of the Remote Config that limit was decided under. `predict`
     * takes it once, when the call starts, and keeps it, so that a Remote
     * Config arriving during the call cannot leave the timeout of one version
     * beside the number of another.
     */
    forPredict: () => ({
      token,
      predictTimeoutMs: inEffect("predictTimeoutMs").value,
      remoteConfigVersion: remoteConfigVersion(),
    }),

    /** Number of buffered events at which a flush is forced. */
    maxBufferSize: () => inEffect("maxBufferSize").value,

    /** How long the flush timer waits when it is next scheduled, in milliseconds. */
    flushIntervalMs: () => inEffect("flushIntervalMs").value,

    /** Whether the SDK logs. Read at every line. */
    loggingEnabled: () => inEffect("loggingEnabled").value,

    /** Whether a prediction latency report is sent after `predict`. */
    latencyTrackingEnabled: () => inEffect("latencyTrackingEnabled").value,
  };
}

/** A requested value as a log line shows it; never throws. */
function describeRequested(value) {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  try {
    return String(value);
  } catch (error) {
    return typeof value;
  }
}
