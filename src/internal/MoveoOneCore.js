import axios from "axios";
import { version as LIB_VERSION } from "../../package.json";
import { createSettings } from "./settings";

/**
 * Where an SDK instance sends its requests and its log lines. Integrators
 * always get this one, through `MoveoOne`; only the tests build another.
 */
export const PRODUCTION_ENVIRONMENT = Object.freeze({
  eventServiceUrl: "https://api.moveo.one",
  dolphinUrl: "https://dolphin-prod-229920351162.europe-west1.run.app",
  log: (msg) => console.log("MoveoOne ->", msg),
});

/**
 * The whole SDK, with its environment passed in. Internal: Integrators use
 * `MoveoOne`, which fixes the environment to production.
 */
export class MoveoOneCore {
  /**
   * @param {string} token - API token
   * @param {Object} environment - see `PRODUCTION_ENVIRONMENT`
   * @throws {Error} If token is invalid
   */
  constructor(token, environment) {
    if (typeof token !== "string" || token.trim() === "") {
      throw new Error("Invalid token provided");
    }
    this.environment = environment;
    this.token = token;
    this.buffer = [];
    this.logging = false;
    this.flushInterval = 10 * 1000; // 10 seconds
    this.settings = createSettings((line) => this.log(line));
    this.flushTimeout = null;
    this.started = false;
    this.context = "";
    this.sessionId = "";
    this.customPush = false;
    this.latencyTrackingEnabled = true; // Default to true
  }

  initialize(token) {
    this.token = token;
  }

  getToken() {
    return this.token;
  }

  setLogging(enabled) {
    this.logging = enabled;
  }

  setFlushInterval(interval) {
    if (interval < 5000 || interval > 60000) {
      this.log("Flush interval must be between 5000ms and 60000ms.");
    } else {
      this.flushInterval = interval;
    }
  }

  /**
   * Sets how long a prediction may take before it is reported as a timeout
   * @param {number} timeoutMs - Time limit in milliseconds
   */
  setPredictTimeout(timeoutMs) {
    this.settings.setOption("predictTimeoutMs", timeoutMs);
  }

  /**
   * Sets how many events are buffered before a flush is forced
   * @param {number} size - Number of events
   */
  setMaxBufferSize(size) {
    this.settings.setOption("maxBufferSize", size);
  }

  isCustomFlush() {
    return this.customPush;
  }

  start(context, metadata = {}) {
    if (!this.started) {
      this.log("start");
      this.flushOrRecord(true);
      this.started = true;
      this.context = context;
      this.sessionId = `sid_${this.generateUUID()}`;

      const enrichedMetadata = {
        libVersion: LIB_VERSION,
        ...metadata,
      };

      this.addEventToBuffer(
        context,
        "start_session",
        {},
        enrichedMetadata
      );
      this.flushOrRecord(false);
    }
  }

  track(context, moveoOneData) {
    this.log("track");
    const properties = this.prepareProperties(moveoOneData);
    this.trackInternal(context, properties, moveoOneData.metadata || {});
  }

  tick(moveoOneData) {
    this.log("tick");
    const properties = this.prepareProperties(moveoOneData);
    this.tickInternal(properties, moveoOneData.metadata || {});
  }

  updateSessionMetadata(metadata) {
    this.log("update session metadata");
    if (this.started) {
      this.addEventToBuffer(
        this.context,
        "update_metadata",
        {},
        metadata
      );
      this.flushOrRecord(false);
    }
  }

  updateAdditionalMetadata(additionalMetadata) {
    this.log("update additional metadata");
    if (this.started) {
      this.buffer.push({
        c: this.context,
        type: "update_metadata",
        t: Date.now(),
        prop: {},
        meta: {},
        additionalMeta: additionalMetadata,
        sId: this.sessionId,
      });
      this.flushOrRecord(false);
    }
  }

  trackInternal(context, properties, metadata) {
    if (!this.started) {
      this.start(context, metadata);
    }
    this.addEventToBuffer(context, "track", properties, metadata);
    this.flushOrRecord(false);
  }

  tickInternal(properties, metadata) {
    if (!this.context) {
      this.verifyContext(this.context);
      this.start(this.context, metadata);
    }
    this.addEventToBuffer(
      this.context,
      "track",
      properties,
      metadata
    );
    this.flushOrRecord(false);
  }

  flushOrRecord(isStopOrStart) {
    if (!this.customPush) {
      if (this.buffer.length >= this.settings.maxBufferSize() || isStopOrStart) {
        this.flush();
      } else {
        if (!this.flushTimeout) {
          this.setFlushTimeout();
        }
      }
    }
  }

  addEventToBuffer(context, type, prop, metadata) {
    this.buffer.push({
      c: context,
      type: type,
      t: Date.now(),
      prop: prop,
      meta: metadata,
      sId: this.sessionId,
    });
  }

  flush() {
    if (!this.customPush) {
      this.log("flush");
      this.clearFlushTimeout();
      if (this.buffer.length > 0) {
        const dataToSend = [...this.buffer];
        this.sendDataToServer(dataToSend);
        this.buffer = [];
      }
    }
  }

  customFlush() {
    if (this.customPush) {
      const dataToSend = [...this.buffer];
      this.buffer = [];
      return dataToSend;
    }
    return [];
  }

  sendDataToServer(dataToSend) {
    axios
      .post(
        `${this.environment.eventServiceUrl}/api/analytic/event`,
        { events: dataToSend },
        {
          headers: { Authorization: this.token },
        }
      )
      .then((response) => this.log(response.data))
      .catch((error) => this.log(error));
  }

  setFlushTimeout() {
    this.log("setting flush timeout");
    this.flushTimeout = setTimeout(() => {
      this.flush();
    }, this.flushInterval);
  }

  clearFlushTimeout() {
    if (this.flushTimeout) {
      clearTimeout(this.flushTimeout);
      this.flushTimeout = null;
    }
  }

  verifyContext(context) {
    if (typeof context !== "string" || context.trim() === "") {
      throw new Error("Invalid context provided.");
    }
  }

  verifyProps(props) {
    if (typeof props !== "object" || props === null) {
      throw new Error("Invalid properties provided.");
    }
  }

  log(msg) {
    if (this.logging) {
      this.environment.log(msg);
    }
  }

  isStarted() {
    return this.started;
  }

  getContext() {
    return this.context;
  }

  /**
   * Enable or disable latency tracking for predict method
   * @param {boolean} enabled - Whether to enable latency tracking
   * @throws {Error} If session is not started
   */
  calculateLatency(enabled) {
    if (!this.started) {
      throw new Error("Session must be started before calling calculateLatency. Call start() method first.");
    }
    
    if (typeof enabled !== "boolean") {
      throw new Error("calculateLatency parameter must be a boolean value");
    }
    
    this.latencyTrackingEnabled = enabled;
  }

  prepareProperties(moveoOneData) {
    let properties = {};
    properties["sg"] = moveoOneData.semanticGroup || "";
    properties["eID"] = moveoOneData.id || "";
    properties["eA"] = moveoOneData.action || "";
    properties["eT"] = moveoOneData.type || "";

    if (typeof moveoOneData.value === "string") {
      properties["eV"] = moveoOneData.value;
    } else if (Array.isArray(moveoOneData.value)) {
      properties["eV"] = moveoOneData.value.join(",");
    } else if (typeof moveoOneData.value === "number") {
      properties["eV"] = moveoOneData.value.toString();
    } else {
      properties["eV"] = "-";
    }

    return properties;
  }

  /**
   * Makes a prediction request to the Dolphin service
   * @param {string} modelId - The model ID to use for prediction
   * @returns {Promise<Object>} Promise that resolves to prediction result or error
   */
  async predict(modelId) {
    // Validate model ID
    if (typeof modelId !== "string" || modelId.trim() === "") {
      return {
        success: false,
        status: "invalid_model_id",
        message: "Model ID is required and must be a non-empty string"
      };
    }

    // Check if token is available
    if (!this.token || this.token.trim() === "") {
      return {
        success: false,
        status: "not_initialized",
        message: "MoveoOne must be initialized with a valid token before using predict method"
      };
    }

    // Ensure session is started
    if (!this.started || !this.sessionId) {
      return {
        success: false,
        status: "no_session",
        message: "Session must be started before making predictions. Call start() method first."
      };
    }

    this.log(`predict - request for model: "${modelId}"`);
    
    // The timeout in effect when the call starts applies to the whole call
    const timeoutMs = this.settings.predictTimeoutMs();

    // Start timing for latency tracking
    const startTime = performance.now();
    
    try {
      const response = await axios({
        method: "post",
        url: `${this.environment.dolphinUrl}/api/models/${encodeURIComponent(modelId)}/predict`,
        data: {
          events: this.buffer,
          session_id: this.sessionId
        },
        headers: {
          Authorization: this.token,
          "Content-Type": "application/json"
        },
        timeout: timeoutMs
      });

      this.log(`predict - response for model "${modelId}":`, response.data);
      
      const { data, status } = response;
      
      // Calculate execution time
      const endTime = performance.now();
      const totalExecutionTimeMs = Math.round(endTime - startTime);
      
      // Send latency data asynchronously if tracking is enabled
      if (this.latencyTrackingEnabled) {
        // Use setTimeout to ensure this doesn't block the response
        setTimeout(() => {
          this.sendLatencyData(modelId, totalExecutionTimeMs, {});
        }, 0);
      }
      
      // Handle 202 responses (pending states)
      if (status === 202) {
        return {
          success: false,
          status: "pending",
          message: data.message || "Model is loading"
        };
      }
      
      // Handle successful prediction (200)
      if (status === 200 && data) {
        return {
          success: true,
          status: "success",
          prediction_probability: data.prediction_probability,
          prediction_binary: data.prediction_binary
        };
      }
      
      // Handle unexpected response format
      return {
        success: false,
        status: "server_error",
        message: "Unexpected server response"
      };

    } catch (error) {
      
      this.log(`predict - error for model "${modelId}":`, error.message);
      
      // Calculate execution time for error cases too
      const endTime = performance.now();
      const totalExecutionTimeMs = Math.round(endTime - startTime);
      
      // Send latency data asynchronously if tracking is enabled (including timeout/error cases)
      if (this.latencyTrackingEnabled) {
        setTimeout(() => {
          this.sendLatencyData(modelId, totalExecutionTimeMs, {});
        }, 0);
      }
      
      if (error.code === "ECONNABORTED" || error.message.includes("timeout")) {
        return {
          success: false,
          status: "timeout",
          message: `Request timed out after ${timeoutMs}ms`
        };
      }

      if (error.response) {
        const { status, data } = error.response;
        
        switch (status) {
          case 401:
            return {
              success: false,
              status: "unauthorized",
              message: "Authentication token is invalid or expired"
            };
          case 403:
            return {
              success: false,
              status: "forbidden",
              message: "Access denied to this model"
            };
          case 404:
            return {
              success: false,
              status: "not_found",
              message: "Model not found or not accessible"
            };
          case 409:
            return {
              success: false,
              status: "conflict",
              message: "Conditional event is not found"
            };
          case 422:
            return {
              success: false,
              status: "target_already_reached",
              message: "Completion target already reached - prediction not applicable"
            };
          case 500:
            return {
              success: false,
              status: "server_error",
              message: "Server error processing prediction request"
            };
          default:
            return {
              success: false,
              status: "server_error",
              message: data.detail || `Server error with status ${status}`
            };
        }
      }

      if (error.request) {
        return {
          success: false,
          status: "network_error",
          message: "Network error - please check your connection"
        };
      }

      return {
        success: false,
        status: "unknown_error",
        message: error.message || "An unexpected error occurred"
      };
    }
  }

  /**
   * Sends latency data to the prediction-latency endpoint asynchronously
   * @param {string} modelId - The model ID used for prediction
   * @param {number} totalExecutionTimeMs - Total execution time in milliseconds
   * @param {Object} latencyData - Additional latency data (currently empty object)
   */
  async sendLatencyData(modelId, totalExecutionTimeMs, latencyData = {}) {
    try {
      await axios({
        method: "post",
        url: `${this.environment.dolphinUrl}/api/prediction-latency`,
        data: {
          model_id: modelId,
          session_id: this.sessionId,
          client: "js",
          total_execution_time_ms: totalExecutionTimeMs,
          latency_data: latencyData
        },
        headers: {
          Authorization: this.token,
          "Content-Type": "application/json"
        },
        timeout: 5000 // 5 second timeout for latency data
      });
      
      this.log(`Latency data sent for model "${modelId}": ${totalExecutionTimeMs}ms`);
    } catch (error) {
      this.log(`Failed to send latency data for model "${modelId}":`, error.message);
      // Don't throw error - latency tracking should not affect client experience
    }
  }

  generateUUID() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}