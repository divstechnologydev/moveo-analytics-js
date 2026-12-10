// Run by nodeProcess.test.js in a Node process of its own, with the test seam
// bundled for Node as its first argument: creates an SDK instance against the
// address given, with the retry delay and the time limit Integrators get, and
// does nothing else. The process must end by itself.
const [seam, eventServiceUrl] = process.argv.slice(2);
const { buildSdk } = require(seam);

const sdk = buildSdk("test-token", {
  eventServiceUrl,
  dolphinUrl: eventServiceUrl,
  log: (line) => console.log(line),
});
sdk.setLogging(true);
