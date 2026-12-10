import axios from "axios";
import { version as LIB_VERSION } from "../../package.json";
import { remoteConfigFrom } from "./settings";

const REMOTE_CONFIG_PATH = "/api/remote-config";

/**
 * Asks the Event Service once for the Remote Config of the Organization the
 * Token belongs to. Never rejects. Resolves with one of:
 *
 *   { remoteConfig }       the Remote Config received, ready to be obeyed
 *   { failure, mayPass }   why there is none, as text for the log, and
 *                          whether the cause may pass so that trying again
 *                          is worthwhile
 *
 * @param {Object} request
 * @param {string} request.eventServiceUrl - address of the Event Service, no trailing slash
 * @param {string} request.token
 * @param {number} request.timeoutMs - the longest the whole request may take
 */
export async function fetchRemoteConfig({ eventServiceUrl, token, timeoutMs }) {
  const address = `${eventServiceUrl}${REMOTE_CONFIG_PATH}`;
  // The SDK's own timer, for the request as a whole. axios's `timeout` is not
  // that under Node: it only limits how long the connection may stay idle.
  const abandon = new AbortController();
  let timeLimitPassed = false;
  const timer = inBackground(
    setTimeout(() => {
      timeLimitPassed = true;
      abandon.abort();
    }, timeoutMs)
  );
  let response;
  try {
    response = await axios.get(address, {
      params: { platform: "js", lib_version: LIB_VERSION },
      headers: { Authorization: token, "Cache-Control": "no-store" },
      maxRedirects: 0,
      signal: abandon.signal,
    });
  } catch (error) {
    if (timeLimitPassed) {
      return { failure: `no response within ${timeoutMs}ms`, mayPass: true };
    }
    if (!error || !error.response) {
      return { failure: (error && error.message) || "no response", mayPass: true };
    }
    response = error.response;
  } finally {
    clearTimeout(timer);
  }

  // Two rules keep a redirect from setting the SDK's values, because the two
  // places the SDK runs differ. Node obeys `maxRedirects: 0`: the redirect
  // answer itself arrives here and is refused below by its status. A browser
  // follows a redirect before JavaScript sees a response and offers no way to
  // turn that off, so there the response is checked afterwards, by where it
  // finally came from. When the response does not say where it came from, as
  // under Node, it is used.
  const finalAddress = finalAddressOf(response);
  if (finalAddress !== undefined && withoutQuery(finalAddress) !== address) {
    return {
      failure: "the response came from another address and was discarded",
      mayPass: false,
    };
  }
  const { status } = response;
  if (status >= 300 && status < 400) {
    return {
      failure: `the request was redirected (HTTP status ${status}) and redirects are not followed`,
      mayPass: false,
    };
  }
  if (status !== 200) {
    return { failure: `HTTP status ${status}`, mayPass: status >= 500 };
  }
  const remoteConfig = remoteConfigFrom(response.data);
  if (!remoteConfig) {
    return { failure: "the response is not a JSON object", mayPass: false };
  }
  return { remoteConfig };
}

/**
 * Lets a timer wait without keeping a Node process alive for it. In a browser
 * a timer is a plain number and there is nothing to do.
 */
export function inBackground(timer) {
  if (timer && typeof timer.unref === "function") {
    timer.unref();
  }
  return timer;
}

/**
 * The address the response was finally served from, after any redirects, or
 * undefined when the HTTP stack does not say. A browser's XMLHttpRequest has
 * `responseURL`; Node's HTTP stack has `responseUrl` on the incoming message,
 * and only when it followed redirects.
 */
function finalAddressOf(response) {
  const request = response.request;
  const address =
    request && (request.responseURL || (request.res && request.res.responseUrl));
  return typeof address === "string" && address !== "" ? address : undefined;
}

function withoutQuery(address) {
  return address.split(/[?#]/)[0];
}
