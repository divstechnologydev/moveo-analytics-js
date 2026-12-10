// Test tooling only: this file and test/ are excluded from the published
// package (.npmignore). The Babel settings live here, not in .babelrc, so the
// tests run the source as the Node running them understands it and the build's
// own targets stay untouched.
module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/test/**/*.test.js"],
  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/examples/"],
  modulePathIgnorePatterns: ["<rootDir>/examples/"],
  transform: {
    "\\.js$": [
      "babel-jest",
      {
        babelrc: false,
        configFile: false,
        presets: [["@babel/preset-env", { targets: { node: "current" } }]],
      },
    ],
  },
};
