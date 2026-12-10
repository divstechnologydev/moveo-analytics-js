import { MoveoOneCore, PRODUCTION_ENVIRONMENT } from "./internal/MoveoOneCore";

/**
 * MoveoOne Analytics SDK
 * @class MoveoOne
 */
export class MoveoOne extends MoveoOneCore {
  static instance = null;

  /**
   * Initializes MoveoOne instance
   * @param {string} token - API token
   * @param {Object} [options] - `{ remoteConfigEnabled: false }` turns Remote
   *   Config off; anything else, and leaving it out, leaves it on
   * @throws {Error} If token is invalid
   */
  constructor(token, options) {
    super(token, PRODUCTION_ENVIRONMENT, options);
  }

  /**
   * The shared instance, created by the first call from its token and
   * options. Later calls ignore both; `initialize` changes them.
   */
  static getInstance(token, options) {
    if (!MoveoOne.instance) {
      MoveoOne.instance = new MoveoOne(token, options);
    }
    return MoveoOne.instance;
  }
}
