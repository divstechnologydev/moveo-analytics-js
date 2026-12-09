/**
 * The one place an SDK instance holds what decides its behaviour: the Token,
 * the Options the Integrator set in code, and the Remote Config fetched for
 * that Token. For each setting the value in effect is the Remote Config value
 * if set, otherwise the Option if set, otherwise the built-in default.
 */

/**
 * The allowed range and the built-in default of each numeric setting, and the
 * name of its field in a Remote Config response. This is the one place the
 * ranges are fixed, for Options and received values alike; nothing read at
 * run time can widen them. They must agree with the ranges fixed in the UI
 * API and in the other SDKs.
 */
const NUMERIC_SETTINGS = Object.freeze({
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
});

/**
 * Brings a requested value of a numeric setting into its allowed range.
 *
 * @returns {{ outcome: "accepted" | "clamped" | "ignored", value?: number }}
 *   `ignored` for anything that is not a whole number, and then no value
 */
export function toAllowedValue(name, requested) {
  const { min, max } = NUMERIC_SETTINGS[name];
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
 * value that is not a whole number is left out, as if it had not been set,
 * and unknown fields are ignored.
 */
export function remoteConfigFrom(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const remoteConfig = {
    version: Number.isInteger(body.version) && body.version > 0 ? body.version : 0,
  };
  for (const name of Object.keys(NUMERIC_SETTINGS)) {
    const received = body[NUMERIC_SETTINGS[name].remoteField];
    const { outcome, value } = toAllowedValue(name, received);
    if (outcome !== "ignored") {
      remoteConfig[name] = value;
    }
  }
  return Object.freeze(remoteConfig);
}

/**
 * The Remote Config is held in memory only, belongs to the Token held with
 * it, and is dropped when the Token changes.
 *
 * @param {string} token
 * @param {(line: string) => void} log - receives a line whenever a requested
 *   value is not used as given, and whenever the values in effect may have
 *   changed; the caller decides whether it is printed
 */
export function createSettings(token, log) {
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
    return { value: NUMERIC_SETTINGS[name].builtIn, source: "default" };
  };

  const remoteConfigVersion = () => (remoteConfig ? remoteConfig.version : 0);

  const logValuesInEffect = () => {
    const values = Object.keys(NUMERIC_SETTINGS).map((name) => {
      const { label, unit } = NUMERIC_SETTINGS[name];
      const { value, source } = inEffect(name);
      return `${label}: ${value}${unit} (${source}).`;
    });
    log([`Remote Config version ${remoteConfigVersion()}.`, ...values].join(" "));
  };

  return {
    /** The Token sent on every request, and the one the Remote Config belongs to. */
    token: () => token,

    /**
     * Takes the Token of an `initialize` call. A Remote Config held for
     * another Token is dropped in the same step.
     */
    initialize(newToken) {
      const tokenChanged = newToken !== token;
      token = newToken;
      if (remoteConfig && tokenChanged) {
        remoteConfig = null;
        log("Remote Config dropped: the Token has changed.");
        logValuesInEffect();
      }
    },

    /** Whether a Remote Config has been fetched for the current Token. */
    hasRemoteConfig: () => remoteConfig !== null,

    /** 0 until a Remote Config has been fetched for the current Token. */
    remoteConfigVersion,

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
     * Sets the Option for a numeric setting. A value outside the allowed range
     * is clamped to the nearest limit; one that is not a whole number is
     * ignored and the Option keeps what it had. Never throws.
     */
    setOption(name, requested) {
      const { label, min, max, builtIn } = NUMERIC_SETTINGS[name];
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

    /** Time limit of a prediction request, in milliseconds. */
    predictTimeoutMs: () => inEffect("predictTimeoutMs").value,

    /** Number of buffered events at which a flush is forced. */
    maxBufferSize: () => inEffect("maxBufferSize").value,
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
