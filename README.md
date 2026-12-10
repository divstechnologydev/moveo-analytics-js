# Moveo One Analytics JavaScript SDK

<div align="center">
  <img src="https://www.moveo.one/assets/og_white.png" alt="Moveo Analytics Logo" width="200" />
</div>

**Current version: 1.1.0**

## Table of Contents

- [Introduction](#introduction)
- [Quick Start Guide](#quick-start-guide)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Library Initialization](#library-initialization)
  - [Setup](#setup)
  - [Metadata and Additional Metadata](#metadata-and-additional-metadata)
  - [Track Data](#track-data)
- [Remote Config](#remote-config)
- [Upgrading to 1.1.0](#upgrading-to-110)
- [Event Types and Actions](#event-types-and-actions)
- [Prediction API](#prediction-api)
- [Comprehensive Example Usage](#comprehensive-example-usage)
- [Obtain API Key](#obtain-api-key)
- [Dashboard Access](#dashboard-access)
- [Support](#support)
- [Running the Tests](#running-the-tests)

## Introduction

Moveo One Analytics is a user cognitive-behavioral analytics tool that provides deep insights into user interactions and behavior patterns. This SDK offers a pure JavaScript implementation that can be seamlessly integrated into any JavaScript environment, from web applications to React components.

## Quick Start Guide

### Prerequisites

- A valid Moveo One API key

### Installation

```bash
npm install moveo-one-analytics-js
# or
yarn add moveo-one-analytics-js
```

### Library Initialization

```javascript
import { MoveoOne } from "moveo-one-analytics-js";

// Initialize with your API token
const analytics = MoveoOne.getInstance("<YOUR_API_TOKEN>");
```

`getInstance` returns at once. The first call creates the instance and starts fetching your organization's [Remote Config](#remote-config) in the background, unless you turn that off with the optional second argument. Later calls return the same instance and ignore their arguments.

### Setup

Every setter is optional:

```javascript
// Logging to the console, for debugging.
// A value set in Remote Config overrides this one.
analytics.setLogging(true);

// Flush interval, in milliseconds: how long buffered events wait before they are sent.
// A value set in Remote Config overrides this one.
analytics.setFlushInterval(5000); // 5 seconds

// Predict timeout, in milliseconds.
// A value set in Remote Config overrides this one.
analytics.setPredictTimeout(800);

// Max buffer size: the number of buffered events at which a flush is forced.
// A value set in Remote Config overrides this one.
analytics.setMaxBufferSize(200);

// Latency tracking for predictions. Can only be called after start().
// A value set in Remote Config overrides this one.
analytics.start("checkout_flow");
analytics.calculateLatency(true);
```

| Setter | Unit | Default | Allowed range |
|--------|------|---------|---------------|
| `setFlushInterval(interval)` | milliseconds | 10000 (10 seconds) | 5000 to 60000 |
| `setLogging(enabled)` | `true` / `false` | `false` | |
| `calculateLatency(enabled)` | `true` / `false` | `true` | |
| `setPredictTimeout(timeoutMs)` | milliseconds | 500 | 100 to 5000 |
| `setMaxBufferSize(size)` | events | 500 | 10 to 5000 |

`setPredictTimeout` and `setMaxBufferSize` are new in version 1.1.0. A predict timeout or max buffer size outside the allowed range is not rejected: it is clamped to the nearest limit, and the library logs that it did so when logging is enabled. For example, `setPredictTimeout(50)` applies 100 ms. A value that is not a whole number is ignored and logged, and the setting keeps its previous value.

`setFlushInterval` works as in earlier versions: a value outside 5000 to 60000 ms (5 to 60 seconds) is refused and logged, and the flush interval keeps its previous value.

A new predict timeout applies from the next `predict` call, a new max buffer size from the next tracked event, and a new flush interval from the next time the flush timer is scheduled.

Each of these five settings can also be set in [Remote Config](#remote-config), and a value set there overrides the one set in code. A flush interval set in Remote Config can be anywhere from 1 to 300 seconds, so it can be shorter or longer than `setFlushInterval` accepts.

Buffered events are sent when the flush interval has passed or the max buffer size is reached. The library does not send them when the tab is closed or the page is left, so events still buffered at that moment are lost. A shorter flush interval narrows what can be lost; a longer one, set in code or in Remote Config, widens it.

### Metadata and Additional Metadata

#### Session Metadata

Session metadata should split sessions by information that influences content or creates visually different variations of the same application. Sessions split by these parameters will be analyzed separately by our UX analyzer.

**Session metadata examples:**
```javascript
sessionMetadata.put("test", "a");
sessionMetadata.put("locale", "eng");
```

#### Additional Metadata

Additional metadata is used for data enrichment and enables specific queries or analysis by the defined split.

**Additional metadata examples:**
```javascript
additionalMetadata.put("user_country", "US");
additionalMetadata.put("company", "example_company");
additionalMetadata.put("user_role", "admin"); // or "user", "manager", "viewer"
additionalMetadata.put("acquisition_channel", "organic"); // or "paid", "referral", "direct"
additionalMetadata.put("device_category", "mobile"); // or "desktop", "tablet"
additionalMetadata.put("subscription_plan", "pro"); // or "basic", "enterprise"
additionalMetadata.put("has_purchased", "true"); // or "false"
```

### Track Data

#### Understanding start() Calls and Context

**Single Session, Single Start**

You **do not need multiple start() calls for multiple contexts**. The `start()` method is called only **once at the beginning of a session** and must be called before any `track()` or `tick()` calls.

#### When to Use Each Tracking Method

**Use `track()` when:**
- You want to explicitly specify the event context
- You need to change context between events
- You want to use different context than the one specified in the start method

**Use `tick()` when:**
- You're tracking events within the same context
- You want tracking without explicitly defining context
- You want to track events in the same context specified in the start method

#### Context Definition

- **Context** represents large, independent parts of the application and serves to divide the app into functional units that can exist independently of each other
- Examples: `onboarding`, `main_app_flow`, `checkout_process`

#### Semantic Groups

- **Semantic groups** are logical units **within a context** that group related elements
- Depending on the application, this could be a group of elements or an entire screen (most common)
- Examples: `navigation`, `user_input`, `content_interaction`

#### Tracking Examples

```javascript
// Start the session
analytics.start("checkout_flow", {
  version: "1.0.0",
  environment: "production"
});

// Track an event with explicit context
analytics.track("checkout_flow", {
  semanticGroup: "payment",
  id: "submit_button",
  type: "button",
  action: "click",
  value: "complete"
});

// Track an event in the same context (using tick)
analytics.tick({
  semanticGroup: "navigation",
  id: "back_button",
  type: "button",
  action: "click",
  value: "go_back"
});
```

## Remote Config

Remote Config lets you change how the library behaves on a website, in a web app or on a server that is already deployed, without a new deployment. It is a set of values held in Moveo One for your organization. There is one Remote Config per organization, so it applies wherever that organization's API token is used and nowhere else.

### Where to set it

Remote Config is set in the [Moveo One App](https://app.moveo.one/), in the settings of your organization. Changing it requires the admin role on the organization; other members can see the current values. No change to your code is needed: the library picks up whatever is set there.

### What it controls

Remote Config can set the same five settings you can set in code:

| Setting | Setter in code | Remote Config range |
|---------|----------------|---------------------|
| Predict timeout | `setPredictTimeout(timeoutMs)` | 100 to 5000 ms |
| Max buffer size | `setMaxBufferSize(size)` | 10 to 5000 events |
| Flush interval | `setFlushInterval(interval)` | 1 to 300 seconds |
| Logging | `setLogging(enabled)` | on / off |
| Latency tracking | `calculateLatency(enabled)` | on / off |

Each setting is independent: your organization can set one remotely and leave the others unset. Nothing else is remotely configurable.

### Precedence

For each setting, the library uses the first of these that is set:

1. the value in **Remote Config**,
2. the value **set in code** with the setter,
3. the **default**.

A remote value overrides the setter in both directions. Logging enabled in code can be switched off remotely, and latency tracking disabled in code can be switched on remotely. If your organization sets nothing in Remote Config, the library behaves exactly as your code and the defaults say.

Remotely enabled logging prints exactly the lines `setLogging(true)` prints, and in a browser it prints them in the console of every visitor. It is intended for short diagnostic periods and should be switched off again afterwards.

### When it is fetched

- The library fetches Remote Config when the instance is created with `MoveoOne.getInstance(token)`, and when you call `initialize` with a different API token, and at no other time. There is no periodic refresh, and no refresh when a tab is shown again or the route changes.
- The fetch runs in the background. `getInstance` and `initialize` return immediately, and tracking, flushing and `predict` never wait for it.
- The library fetches once per API token: once the fetch has succeeded, calling `initialize` again with the same API token makes no further request; if the fetch failed, that call tries again. Calling it with a different API token discards the values fetched for the previous one and fetches for the new one.
- If the fetch fails, the library carries on with the values set in code or the defaults. A failure that may be momentary (no connection, a timeout, a server error) is retried once, 5 seconds later.
- The request goes to the same host the library already sends events to, so a site with a Content Security Policy does not have to allow a new address.

In practice:

- **In a browser, once per page load.** A multi-page website fetches on every page, and so does a reload or a second tab. A single-page app fetches once, when it loads, and not on route changes. A change made to Remote Config reaches a visitor the next time they load a page.
- **On a server, once per process.** A long-running Node process keeps the values it fetched when it started, and picks up a change at its next restart. A script that has finished its own work does not wait for the retry; a request still open on a connection that does not answer is abandoned after 10 seconds.

### When a fetched value takes effect

A fetched value is used from the moment it arrives, on the same page or in the same process:

| Setting | Takes effect |
|---------|--------------|
| Predict timeout | at the next `predict` call |
| Max buffer size | at the next tracked event |
| Flush interval | the next time the flush timer is scheduled; a timer already running is left to fire |
| Logging | immediately |
| Latency tracking | immediately |

### Nothing is stored in the browser

Remote Config is held in memory only. The library writes nothing to `localStorage`, `sessionStorage`, cookies or any other browser storage for it. Each page load therefore uses the values set in code or the defaults until the fetch returns, and for the whole page load when the visitor is offline.

### Turning Remote Config off

Remote Config is on by default. To turn it off, pass `{ remoteConfigEnabled: false }` as the second argument when you create the instance:

```javascript
const analytics = MoveoOne.getInstance("YOUR_API_KEY", { remoteConfigEnabled: false });
```

The second argument is optional: `MoveoOne.getInstance("YOUR_API_KEY")` without it leaves Remote Config on. When it is off, the library makes no Remote Config request at all, and only the values set in code and the defaults apply.

If your site also calls `initialize(token)`, pass `{ remoteConfigEnabled: false }` there as well. `initialize` with the API token alone turns Remote Config on:

```javascript
analytics.initialize("YOUR_API_KEY", { remoteConfigEnabled: false });
```

## Upgrading to 1.1.0

Version 1.1.0 needs no code changes: every existing method keeps its name and arguments. A site that changes nothing can observe four things after upgrading:

- **One new request per page load.** The library fetches your organization's [Remote Config](#remote-config) when the instance is created, from the host it already sends events to. Until your organization sets something there, it changes nothing. See [Turning Remote Config off](#turning-remote-config-off) if you do not want the request.
- **The default predict timeout is 500 ms.** It was fixed at 400 ms in earlier versions, so a `predict` call that sets nothing waits up to 100 ms longer before it reports a timeout. Call `setPredictTimeout(400)` to keep the earlier value. See [Predict Timeout](#predict-timeout).
- **The library reports version 1.1.0.** This is the `libVersion` sent with the session start event. The version number matches the Moveo One iOS, Android, Flutter and React Native libraries that support Remote Config.
- **The log prints messages only.** With logging on, a request that fails is logged as a short message, with the HTTP status when there is one, where earlier versions printed the whole error object. A batch of events that was sent is logged as the number of events, where earlier versions printed the response body.

The full list of changes is in [CHANGELOG.md](CHANGELOG.md).

## Event Types and Actions

### Available Event Types
- `button` - Interactive buttons and controls
- `input` - Form inputs and text fields
- `text` - Static text content
- `image` - Images and media content
- `link` - Hyperlinks and navigation elements
- `form` - Form containers and submissions
- `container` - Content containers and sections
- `navigation` - Navigation elements and menus

### Available Event Actions
- `click` - User clicks on an element
- `view` - Element comes into view
- `edit` - User modifies input content
- `submit` - Form submission
- `hover` - User hovers over an element
- `scroll` - Scrolling interactions
- `focus` - Element receives focus
- `blur` - Element loses focus

## Prediction API

The MoveoOne library includes a prediction method that allows you to get real-time predictions from your trained models using the current user's session data.

### Latency Tracking

The SDK automatically tracks prediction request latency and sends performance data to the MoveoOne analytics platform. This feature helps monitor model performance and identify optimization opportunities.

**Key Features:**
- Automatic latency measurement for all prediction requests
- Asynchronous data transmission (doesn't affect prediction response time)
- Tracks both successful predictions and error cases (including timeouts)
- Configurable via `calculateLatency()` method, and in Remote Config

**Usage:**
```javascript
// Enable latency tracking (default: true)
moveoOne.calculateLatency(true);

// Disable latency tracking
moveoOne.calculateLatency(false);

// Note: Can only be called after session is started
moveoOne.start("app_context");
moveoOne.calculateLatency(true);
```

A value set in [Remote Config](#remote-config) overrides `calculateLatency`: latency tracking disabled here can be switched on remotely, and the other way round.

### Basic Usage

```javascript
// Make sure to start a session first
moveoOne.start("app_context", {
  version: "1.0.0",
  environment: "production"
});

// Get prediction from a model
const result = await moveoOne.predict("your-model-id");

if (result.success) {
  console.log("Prediction probability:", result.prediction_probability);
  console.log("Binary result:", result.prediction_binary);
} else {
  console.log("Status:", result.status);
  console.log("Message:", result.message);
}
```

### Prerequisites

Before using the predict method, ensure:

1. **Session is started**: Call `moveoOne.start()` before making predictions
2. **Valid token**: The MoveoOne instance must be initialized with a valid API token
3. **Model access**: Your token must have access to the specified model

### Method Signature

```javascript
async predict(modelId): Promise<PredictionResponse>
```

**Parameters:**
- `modelId` (string, required): The ID of the model to use for prediction

**Returns:** Promise that resolves to an object

### Response Examples

#### Successful Prediction

```javascript
{
  success: true,
  status: "success",
  prediction_probability: 0.85,
  prediction_binary: true
}
```

#### Pending Model Loading

```javascript
{
  success: false,
  status: "pending",
  message: "Model is loading"
}
```

#### Error Responses

**Invalid Model ID**
```javascript
{
  success: false,
  status: "invalid_model_id",
  message: "Model ID is required and must be a non-empty string"
}
```

**Not Initialized**
```javascript
{
  success: false,
  status: "not_initialized",
  message: "MoveoOne must be initialized with a valid token before using predict method"
}
```

**No Session Started**
```javascript
{
  success: false,
  status: "no_session",
  message: "Session must be started before making predictions. Call start() method first."
}
```

**Model Not Found**
```javascript
{
  success: false,
  status: "not_found",
  message: "Model not found or not accessible"
}
```

**Conflict (Conditional Event Not Found)**
```javascript
{
  success: false,
  status: "conflict",
  message: "Conditional event is not found"
}
```

**Target Already Reached**
```javascript
{
  success: false,
  status: "target_already_reached",
  message: "Completion target already reached - prediction not applicable"
}
```

**Server Error**
```javascript
{
  success: false,
  status: "server_error",
  message: "Server error processing prediction request"
}
```

**Network Error**
```javascript
{
  success: false,
  status: "network_error",
  message: "Network error - please check your connection"
}
```

**Request Timeout**
```javascript
{
  success: false,
  status: "timeout",
  message: "Request timed out after 500ms"
}
```

The `timeout` status states the predict timeout that applied to that call, so the message shows a different number when the timeout has been set in code or in Remote Config.

### Predict Timeout

The predict timeout is configurable and defaults to **500 milliseconds**. In versions before 1.1.0 it was fixed at 400 milliseconds, so a site that sets nothing waits up to 100 ms longer after upgrading. Call `setPredictTimeout(400)` to keep the earlier value.

```javascript
// Predict timeout, in milliseconds. Allowed range: 100 to 5000.
// A value set in Remote Config overrides this one.
moveoOne.setPredictTimeout(800);
```

The timeout is measured as in earlier versions: it is the time limit of the prediction request. Only its value changed.

### Advanced Usage Example

```javascript
async function getPersonalizedRecommendations(userId) {
  try {
    const prediction = await moveoOne.predict(`recommendation-model-${userId}`);
    
    if (prediction.success) {
      // Prediction completed successfully
      if (prediction.prediction_binary) {
        return {
          showRecommendations: true,
          confidence: prediction.prediction_probability
        };
      } else {
        return {
          showRecommendations: false,
          reason: "Low confidence prediction"
        };
      }
    } else {
      // Handle any non-success state (pending, errors, etc.)
      console.log(`Prediction status: ${prediction.status}`);
      console.log(`Message: ${prediction.message}`);
      return {
        showRecommendations: false,
        reason: `Prediction not available: ${prediction.message}`
      };
    }
  } catch (error) {
    console.error("Unexpected error during prediction:", error);
    return null;
  }
}
```

### Notes

- The `predict` method is **non-blocking** and won't affect your application's performance
- Every prediction request has a timeout to prevent hanging: **500 milliseconds** by default (400 milliseconds in versions before 1.1.0), configurable with `setPredictTimeout` or in Remote Config. See [Predict Timeout](#predict-timeout)
- The method automatically sends the current session ID and all buffered events from the MoveoOne instance
- The method returns a Promise, so you can use async/await or `.then()/.catch()`
- Latency tracking is enabled by default and runs asynchronously without affecting prediction response time; Remote Config can switch it on or off

## Comprehensive Example Usage

```javascript
import { MoveoOne } from "moveo-one-analytics-js";

// Initialize analytics
const analytics = MoveoOne.getInstance("your-api-token-here");
analytics.setLogging(true);

// Start session with metadata
sessionMetadata.put("test", "a");
sessionMetadata.put("locale", "eng");
additionalMetadata.put("app_version", "2.1.0");

// Set additional metadata
additionalMetadata.put("user_country", "US");
additionalMetadata.put("company", "example_company");
additionalMetadata.put("user_role", "admin");
additionalMetadata.put("acquisition_channel", "organic");
additionalMetadata.put("device_category", "mobile");
additionalMetadata.put("subscription_plan", "pro");
additionalMetadata.put("has_purchased", "true");

// Track user interactions
function handleProductClick(productId) {
  analytics.track("ecommerce_app", {
    semanticGroup: "product_catalog",
    id: `product_${productId}`,
    type: "button",
    action: "click",
    value: "view_product"
  });
}

function handleAddToCart(productId) {
  analytics.track("ecommerce_app", {
    semanticGroup: "shopping_cart",
    id: `add_to_cart_${productId}`,
    type: "button",
    action: "click",
    value: "add_item"
  });
}

function handleFormInput(fieldName) {
  analytics.tick({
    semanticGroup: "user_input",
    id: fieldName,
    type: "input",
    action: "edit",
    value: "text_update"
  });
}

// Update session metadata when user changes preferences
function updateUserPreferences(preferences) {
  sessionMetadata.put("test", "a");
  sessionMetadata.put("locale", "eng");
}
```

## Obtain API Key

To get your API key, visit [Moveo One Application](https://app.moveo.one/) and create a new project.

## Dashboard Access

Once your data is being tracked, you can access your analytics through the [Moveo One Dashboard](https://app.moveo.one/).

## Support

For any issues or support, feel free to:
- Open an **issue** on our [GitHub repository](https://github.com/divstechnologydev/moveo-analytics-js/issues)
- Email us at [**info@moveo.one**](mailto:info@moveo.one)

## Running the Tests

For contributors to this library. The tests run under Jest on a development machine. They drive the real SDK against an HTTP server that runs inside the test process, so they need no browser and no network access to Moveo One.

```bash
npm install
npm test
```

To run one file, pass its path: `npm test -- test/predict.test.js`.

One of the tests builds the package with `npm run build` and loads both builds from `dist/`.
