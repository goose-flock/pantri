const expo = require("eslint-config-expo/flat");
module.exports = [
  ...expo,
  { ignores: ["android/**", "docs/**", "dist/**", "dist-web/**", "vendor/**", "modules/*/android/**"] },
  // The v2 data layer and domain code were written with Array<T>; style only, not worth churn in shared files.
  { rules: { "@typescript-eslint/array-type": "off" } },
];
