const { existsSync } = require("node:fs");

/**
 * Everything is in app.json. This only adds Firebase's file once it has been downloaded,
 * so that the app still starts and builds without it (with no push notifications).
 */
module.exports = ({ config }) =>
  existsSync(`${__dirname}/google-services.json`)
    ? { ...config, android: { ...config.android, googleServicesFile: "./google-services.json" } }
    : config;
