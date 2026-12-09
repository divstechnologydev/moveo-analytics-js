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
   * @throws {Error} If token is invalid
   */
  constructor(token) {
    super(token, PRODUCTION_ENVIRONMENT);
  }

  /**
   * The shared instance, created by the first call. Later calls ignore the
   * token.
   */
  static getInstance(token) {
    if (!MoveoOne.instance) {
      MoveoOne.instance = new MoveoOne(token);
    }
    return MoveoOne.instance;
  }
}
