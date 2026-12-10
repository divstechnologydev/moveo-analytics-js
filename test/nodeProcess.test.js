import { execFile, execFileSync } from "child_process";
import fs from "fs";
import net from "net";
import path from "path";
import { startTestServer } from "./support/testServer";
import { REMOTE_CONFIG_PATH } from "./support/testSdk";

const ROOT = path.resolve(__dirname, "..");
const SCRIPT = path.join(__dirname, "support", "createInstanceAndStop.js");

// The test seam as one file a plain Node process can load, without Jest. It
// sits inside the repository so that its import of axios resolves.
let directory;
let seam;

beforeAll(() => {
  directory = fs.mkdtempSync(path.join(ROOT, "node_modules", ".node-process-test-"));
  seam = path.join(directory, "buildSdk.js");
  execFileSync(
    path.join(ROOT, "node_modules", ".bin", "rollup"),
    [
      path.join(ROOT, "src", "internal", "buildSdk.js"),
      "--format=cjs",
      "--external=axios",
      "--plugin=@rollup/plugin-json",
      `--file=${seam}`,
    ],
    { cwd: ROOT, stdio: "pipe" }
  );
}, 60000);

afterAll(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

/** Runs the script in a Node process of its own; says how it ended and when. */
function runScript(eventServiceUrl) {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, seam, eventServiceUrl],
      { cwd: ROOT, timeout: 20000 },
      (error, stdout, stderr) =>
        resolve({
          exitCode: error ? error.code ?? error.signal : 0,
          stdout,
          stderr,
          ranFor: Date.now() - startedAt,
        })
    );
  });
}

/** An address on this machine that nothing is listening at. */
async function unusedAddress() {
  const listener = net.createServer();
  await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return `http://127.0.0.1:${port}`;
}

// The script builds its instance with the 5 second retry delay and the 10
// second time limit Integrators get, so a process that waited for either
// would run for that long.
describe("a Node script that creates an SDK instance and does nothing else", () => {
  test("exits by itself with a retry pending, when the Event Service cannot be reached", async () => {
    const { exitCode, stdout, stderr, ranFor } = await runScript(await unusedAddress());

    expect(stderr).toBe("");
    expect(exitCode).toBe(0);
    expect(stdout).toContain("Remote Config fetch failed: connect ECONNREFUSED");
    expect(ranFor).toBeLessThan(4000);
  }, 25000);

  test("exits by itself with a retry pending, when the Event Service answers with an error", async () => {
    const server = await startTestServer();
    try {
      server.respondTo("GET", REMOTE_CONFIG_PATH, { status: 503 });

      const { exitCode, stdout, ranFor } = await runScript(server.url);

      expect(exitCode).toBe(0);
      expect(stdout).toContain("Remote Config fetch failed: HTTP status 503.");
      expect(server.requestsTo("GET", REMOTE_CONFIG_PATH)).toHaveLength(1);
      expect(ranFor).toBeLessThan(4000);
    } finally {
      await server.close();
    }
  }, 25000);

  test("is kept by a request that gets no answer until the 10 second time limit, then exits without waiting for the retry", async () => {
    const server = await startTestServer();
    try {
      server.respondTo("GET", REMOTE_CONFIG_PATH, { hold: true });

      const { exitCode, stdout, stderr, ranFor } = await runScript(server.url);

      expect(stderr).toBe("");
      expect(exitCode).toBe(0);
      expect(stdout).toContain("Remote Config fetch failed: no response within 10000ms.");
      expect(server.requestsTo("GET", REMOTE_CONFIG_PATH)).toHaveLength(1);
      expect(ranFor).toBeGreaterThanOrEqual(9900);
      expect(ranFor).toBeLessThan(14000); // the retry would be due at 15 seconds
    } finally {
      await server.close();
    }
  }, 25000);

  test("fetches its Remote Config under Node, and exits once it has it", async () => {
    const server = await startTestServer();
    try {
      server.respondTo("GET", REMOTE_CONFIG_PATH, {
        body: { version: 3, predict_timeout_ms: 200 },
      });

      const { exitCode, stdout, ranFor } = await runScript(server.url);

      expect(exitCode).toBe(0);
      expect(stdout).toContain("Remote Config version 3 received.");
      expect(ranFor).toBeLessThan(4000);
    } finally {
      await server.close();
    }
  }, 25000);
});
