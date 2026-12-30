// Homey's Socket.IO 2 and Engine.IO 3 clients expect a callable CommonJS parser.
module.exports = function parseSocketUrl(source) {
  const url = new URL(source.includes("://") ? source : `https://${source}`);
  return {
    source,
    protocol: url.protocol.slice(0, -1),
    host: url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname,
    port: url.port,
    path: url.pathname,
    query: url.search.slice(1),
  };
};
