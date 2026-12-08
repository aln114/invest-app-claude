module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Jest runs CommonJS: turn lazy import() (used for the chart) into require().
    env: { test: { plugins: ['@babel/plugin-transform-dynamic-import'] } },
  };
};
