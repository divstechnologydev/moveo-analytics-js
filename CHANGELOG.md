# Changelog

## 1.1.0 (2026-12-10)

This release adds Remote Config: you can change the library's settings on websites, web apps and servers that are already deployed, without a new deployment. No code changes are needed to upgrade.

### New

#### Remote Config

Your organization can now set five of the library's settings in the [Moveo One App](https://app.moveo.one/), in the organization's settings (admin role required):

| Setting | Range |
|---|---|
| Predict timeout | 100 to 5000 ms |
| Max buffer size | 10 to 5000 events |
| Flush interval | 1 to 300 seconds |
| Logging | on / off |
| Latency tracking | on / off |

- The library fetches Remote Config in the background when the instance is created and when you call `initialize` with an API token it holds no Remote Config for. It never delays your page, tracking or `predict`.
- In a browser that is once per page load: on every page of a multi-page website, and once for a single-page app, not on route changes. On a server it is once per process, so a change is picked up at the next restart.
- The request goes to the host the library already sends events to, so no new address has to be allowed in a Content Security Policy.
- For each setting, the library uses the Remote Config value if one is set, then the value set in code, then the default.
- Nothing is saved in the browser: no `localStorage`, `sessionStorage` or cookies. If the fetch fails or the visitor is offline, the values set in code and the defaults apply.

#### Two new setters

- `setPredictTimeout(timeoutMs)`: 100 to 5000 ms, default 500.
- `setMaxBufferSize(size)`: 10 to 5000 events, default 500.

A value outside the range is clamped to the nearest limit.

### Changes you may notice

- **One new request per page load.** It fetches your organization's Remote Config. To opt out, create the instance with `MoveoOne.getInstance("YOUR_API_KEY", { remoteConfigEnabled: false })`, and pass the same option to `initialize` if you call it. The library then makes no Remote Config request.
- **Remote values override values set in code.** If your organization sets a value in Remote Config, it wins over the matching setter, in both directions: for example, logging enabled in code can be switched off remotely. Until your organization sets something, nothing changes.
- **The default predict timeout is now 500 ms.** It was fixed at 400 ms before. Call `setPredictTimeout(400)` to keep the earlier value.
- **The library reports version 1.1.0** in the session start event, matching the Moveo One iOS, Android, Flutter and React Native libraries that support Remote Config.
- **The log prints messages only.** With logging on, a failed request prints a short message, with the HTTP status when there is one, where earlier versions printed the whole error object, and a sent batch of events prints the number of events, where earlier versions printed the response body.

### Upgrading

```
npm install moveo-one-analytics-js@1.1.0
```

Every existing method keeps its name and arguments. See "Remote Config" and "Upgrading to 1.1.0" in the README for details.
