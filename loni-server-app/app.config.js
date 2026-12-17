// Dynamic config layer over app.json. The nurse app has no maps or location
// features, so there is nothing to inject here; kept so EAS / `expo config`
// keep resolving the same entry point.
module.exports = ({ config }) => config;
