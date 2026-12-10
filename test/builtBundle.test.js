import { execFileSync, execSync } from "child_process";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";

import pkg from "../package.json";
import { EVENTS_PATH, REMOTE_CONFIG_PATH } from "./support/testSdk";

const ROOT = path.resolve(__dirname, "..");
const COMMONJS_BUILD = path.join(ROOT, pkg.main);
const ES_MODULE_BUILD = path.join(ROOT, pkg.module);

const NOWHERE = "http://127.0.0.1:1";
const NO_WAY_OUT = {
  HTTP_PROXY: NOWHERE,
  HTTPS_PROXY: NOWHERE,
  http_proxy: NOWHERE,
  https_proxy: NOWHERE,
  NO_PROXY: "",
  no_proxy: "",
};

/**
 * Runs `script` in a Node process of its own, so that the build is loaded by
 * Node as an Integrator's tooling would load it and not through Jest, and
 * returns what the script printed, parsed as JSON.
 *
 * A build has the production addresses fixed in it and asks for its Remote
 * Config as soon as an instance is created. So that no test reaches the real
 * services, the process is given a proxy at an address on this machine where
 * nothing listens: the request fails before anything leaves the machine. A
 * script that needs the build's requests takes them before they are sent
 * (`reportVersions`).
 */
function inNode(args, script) {
  const printed = execFileSync(process.execPath, [...args, "-e", script], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...NO_WAY_OUT },
  });
  return JSON.parse(printed);
}

/**
 * A script that loads the build at `specifier` with `load` and prints what it
 * exports and whether the MoveoOne it exports can be used.
 */
const describeBuild = (load, specifier) =>
  `const built = ${load}(${JSON.stringify(specifier)});
   console.log(JSON.stringify({
     exports: Object.keys(built),
     kind: typeof built.MoveoOne,
     getInstance: typeof built.MoveoOne.getInstance,
     token: new built.MoveoOne("token-a").getToken(),
   }));`;

/**
 * A script that loads the build at `specifier` with `load`, starts a session
 * on an instance of its MoveoOne and prints the library version the build
 * reports: in its Remote Config request and in its session-start event.
 *
 * The build sends both to the production address, over HTTPS. The script
 * stands a server of its own on this machine and, before the build is loaded,
 * replaces Node's `https.request` and `http.request` with one that sends
 * the request to that server instead, so the two requests arrive there, whole,
 * and nothing leaves the machine. A proxy is not relied on for this: how axios
 * hands an HTTPS request to a proxy differs between its versions (older ones
 * send it whole with `http.request`, newer ones open a tunnel the proxy
 * cannot read), and the range in package.json admits both. Should the
 * replacement ever not be used, the proxy `inNode` names, where nothing
 * listens, still stops the request.
 */
const reportVersions = (load, specifier) =>
  `const http = ${load}("http");
   const reported = {};
   const proxy = http.createServer((request, response) => {
     let body = "";
     request.on("data", (chunk) => (body += chunk));
     request.on("end", () => {
       // Older versions of axios, given a proxy, put the whole address in the path.
       const address = new URL(request.url, "https://production.invalid");
       if (address.pathname === ${JSON.stringify(REMOTE_CONFIG_PATH)}) {
         reported.remoteConfigRequest = address.searchParams.get("lib_version");
       } else if (address.pathname === ${JSON.stringify(EVENTS_PATH)}) {
         reported.sessionStartEvent = JSON.parse(body).events[0].meta.libVersion;
       }
       response.setHeader("Content-Type", "application/json");
       response.end("{}");
       if ("remoteConfigRequest" in reported && "sessionStartEvent" in reported) {
         console.log(JSON.stringify(reported));
         process.exit(0);
       }
     });
   });
   proxy.listen(0, "127.0.0.1", async () => {
     const https = ${load}("https");
     const request = http.request;
     const toThisMachine = (options, onResponse) =>
       request(
         {
           method: options.method,
           path: options.path,
           headers: options.headers,
           host: "127.0.0.1",
           port: proxy.address().port,
         },
         onResponse
       );
     (https.default || https).request = toThisMachine;
     (http.default || http).request = toThisMachine;
     const built = ${load}(${JSON.stringify(specifier)});
     const sdk = new built.MoveoOne("token-a");
     sdk.start("checkout_screen");
     sdk.flush();
   });
   // Should a request never arrive, what did is printed, for the test to fail on.
   setTimeout(() => {
     console.log(JSON.stringify(reported));
     process.exit(0);
   }, 5000);`;

const PACKAGE_VERSION_TWICE = {
  remoteConfigRequest: pkg.version,
  sessionStartEvent: pkg.version,
};

/**
 * Runs `use` with the path of a copy of the ES module build that Node will
 * load as one. Node takes a .js file for an ES module only when a package.json
 * says so, which this package's does not, so the copy is named .mjs. It sits
 * inside the repository so that its import of axios resolves as the build's
 * own would.
 */
function withEsModuleCopy(use) {
  const directory = fs.mkdtempSync(path.join(ROOT, "node_modules", ".bundle-test-"));
  const copy = path.join(directory, "index.esm.mjs");
  try {
    fs.copyFileSync(ES_MODULE_BUILD, copy);
    return use(pathToFileURL(copy).href);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

const ONLY_MOVEO_ONE = {
  exports: ["MoveoOne"],
  kind: "function",
  getInstance: "function",
  token: "token-a",
};

/** The modules a build's text imports, by either module system. */
function importsOf(file) {
  const text = fs.readFileSync(file, "utf8");
  const found = [
    ...text.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g),
    ...text.matchAll(/^\s*import\b[^"'()]*["']([^"']+)["']/gm),
    ...text.matchAll(/^\s*export\b[^"'()]*\bfrom\s*["']([^"']+)["']/gm),
    ...text.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g),
  ];
  return found.map((match) => match[1]);
}

describe("the built package", () => {
  beforeAll(() => {
    execSync("npm run build", { cwd: ROOT, stdio: "pipe" });
  }, 120000);

  test("the entries package.json names are the two builds", () => {
    expect(pkg.main).toBe("dist/index.js");
    expect(pkg.module).toBe("dist/index.esm.js");
  });

  test("the CommonJS build exports MoveoOne and nothing else", () => {
    const loaded = inNode([], describeBuild("require", COMMONJS_BUILD));

    expect(loaded).toEqual(ONLY_MOVEO_ONE);
  });

  test("the ES module build exports MoveoOne and nothing else", () => {
    const loaded = withEsModuleCopy((copy) =>
      inNode(["--input-type=module"], describeBuild("await import", copy))
    );

    expect(loaded).toEqual(ONLY_MOVEO_ONE);
  });

  test("the CommonJS build reports the version in package.json", () => {
    const reported = inNode([], reportVersions("require", COMMONJS_BUILD));

    expect(reported).toEqual(PACKAGE_VERSION_TWICE);
  });

  test("the ES module build reports the version in package.json", () => {
    const reported = withEsModuleCopy((copy) =>
      inNode(["--input-type=module"], reportVersions("await import", copy))
    );

    expect(reported).toEqual(PACKAGE_VERSION_TWICE);
  });

  test("each build imports axios and nothing else", () => {
    expect(importsOf(COMMONJS_BUILD)).toEqual(["axios"]);
    expect(importsOf(ES_MODULE_BUILD)).toEqual(["axios"]);
  });

  // The tests of the source swap these two addresses for a local server's
  // (test/support/publicSdk.js), so this is where they are pinned.
  test("each build has the production addresses of the Event Service and of Dolphin, and no other", () => {
    for (const build of [COMMONJS_BUILD, ES_MODULE_BUILD]) {
      const text = fs.readFileSync(build, "utf8");
      expect([...new Set(text.match(/https?:\/\/[^"'`\s$]+/g))].sort()).toEqual([
        "https://api.moveo.one",
        "https://dolphin-prod-229920351162.europe-west1.run.app",
      ]);
    }
  });

  test("neither build carries the test seam", () => {
    for (const build of [COMMONJS_BUILD, ES_MODULE_BUILD]) {
      expect(fs.readFileSync(build, "utf8")).not.toContain("buildSdk");
    }
  });

  // The automated tests run under Node, which has none of these, so that the
  // SDK looks at no browser object, keeps nothing in browser storage and
  // registers no listener is shown on the text of what is shipped.
  test("neither build names a browser object, browser storage or a listener", () => {
    const names =
      /\b(window|document|navigator|localStorage|sessionStorage|indexedDB|cookie|addEventListener)\b/;
    for (const build of [COMMONJS_BUILD, ES_MODULE_BUILD]) {
      expect(fs.readFileSync(build, "utf8")).not.toMatch(names);
    }
  });
});
