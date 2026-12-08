// Workspace packages are TypeScript with NodeNext-style "./x.js" imports; map them to "./x.ts".
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  if (moduleName.startsWith('.') && moduleName.endsWith('.js') && context.originModulePath.includes('/packages/')) {
    try { return resolve(context, moduleName.replace(/\.js$/, '.ts'), platform); } catch { /* fall through */ }
  }
  return resolve(context, moduleName, platform);
};
module.exports = config;
