/**
 * The settings an SDK instance obeys, held in one place. For each setting the
 * value in effect is the Option the Integrator set in code, otherwise the
 * built-in default.
 */

/**
 * The allowed range and the built-in default of each numeric setting. This is
 * the one place the ranges are fixed; nothing read at run time can widen them.
 * They must agree with the ranges fixed in the UI API and in the other SDKs.
 */
const NUMERIC_SETTINGS = Object.freeze({
  predictTimeoutMs: Object.freeze({
    label: "Predict timeout",
    unit: "ms",
    min: 100,
    max: 5000,
    builtIn: 500,
  }),
  maxBufferSize: Object.freeze({
    label: "Max buffer size",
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
 * @param {(line: string) => void} log - receives a line whenever a setter is
 *   called; the caller decides whether it is printed
 */
export function createSettings(log) {
  const options = {};

  const hasOption = (name) => Object.prototype.hasOwnProperty.call(options, name);
  const effective = (name) =>
    hasOption(name) ? options[name] : NUMERIC_SETTINGS[name].builtIn;

  return {
    /**
     * Sets the Option for a numeric setting. A value outside the allowed range
     * is clamped to the nearest limit; one that is not a whole number is
     * ignored and the Option keeps what it had. Never throws.
     */
    setOption(name, requested) {
      const { label, unit, min, max } = NUMERIC_SETTINGS[name];
      const { outcome, value } = toAllowedValue(name, requested);
      if (outcome === "ignored") {
        log(
          `${label}: requested ${describeRequested(requested)}, not a whole number, ` +
            `ignored, kept ${effective(name)}`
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
      log(
        `${label}: ${effective(name)}${unit} (${hasOption(name) ? "Option" : "default"})`
      );
    },

    /** Time limit of a prediction request, in milliseconds. */
    predictTimeoutMs: () => effective("predictTimeoutMs"),

    /** Number of buffered events at which a flush is forced. */
    maxBufferSize: () => effective("maxBufferSize"),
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
