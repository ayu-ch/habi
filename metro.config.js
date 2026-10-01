// Metro config for Expo SDK 54.
//
// We intentionally keep `unstable_enablePackageExports` ENABLED (the SDK 54
// default). Firebase 12 resolves its React Native build via its "exports" map
// with package exports on, and other packages (e.g. @react-native-community/
// netinfo) REQUIRE package exports — disabling it breaks their resolution
// ("Unable to resolve ./internetReachability").
//
// `.cjs` is added to sourceExts because some deps ship CommonJS-only entries.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

if (!config.resolver.sourceExts.includes('cjs')) {
  config.resolver.sourceExts.push('cjs');
}

// worker/ (Cloudflare Worker) and firestore-tests/ are separate packages — never bundle them.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const serverDirs = ['worker', 'firestore-tests'].map((d) => new RegExp('^' + escape(path.resolve(__dirname, d)) + '[\\\\/].*'));
const prevBlock = config.resolver.blockList;
config.resolver.blockList = [...(Array.isArray(prevBlock) ? prevBlock : prevBlock ? [prevBlock] : []), ...serverDirs];

module.exports = config;
