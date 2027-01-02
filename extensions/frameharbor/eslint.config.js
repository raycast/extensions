const raycast = require("@raycast/eslint-config");

module.exports = [{ ignores: ["dist/**", "raycast-env.d.ts"] }, ...raycast.flat()];
