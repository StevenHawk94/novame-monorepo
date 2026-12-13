/**
 * metro.config.js for @novame/mobile
 *
 * Monorepo + pnpm:
 *   - watchFolders: monorepo root so Metro sees packages/* changes
 *   - nodeModulesPaths: project + monorepo root (pnpm hoists some deps to root)
 *   - unstable_enableSymlinks: pnpm uses symlinks for workspace packages
 *   - unstable_enablePackageExports: packages/core uses subpath exports
 */
const { getDefaultConfig } = require('expo/metro-config');
const fs = require('node:fs');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];
config.resolver.unstable_enableSymlinks = true;
config.resolver.unstable_enablePackageExports = true;
if (!config.resolver.assetExts.includes('lottie')) {
  config.resolver.assetExts.push('lottie');
}
// Supplied music uses .MP3; Metro's extension matching is case-sensitive.
if (!config.resolver.assetExts.includes('MP3')) {
  config.resolver.assetExts.push('MP3');
}

// The catalog emits NFC paths, but macOS can index this asset under its NFD name.
const cushionDirectory = 'assets/burrow-webp/room decoration/cusion';
const brownCafeName = 'Brown Caf\u00e9.webp';
const cushionFiles = fs.readdirSync(path.join(projectRoot, cushionDirectory));
const brownCafeOnDisk = cushionFiles.includes(brownCafeName)
  ? brownCafeName
  : cushionFiles.find(name => name.normalize('NFC') === brownCafeName);

if (brownCafeOnDisk && brownCafeOnDisk !== brownCafeName) {
  const suffix = `/${cushionDirectory}/${brownCafeName}`;
  const resolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const request = moduleName.startsWith('.') && moduleName.endsWith(suffix)
      ? moduleName.slice(0, -brownCafeName.length) + brownCafeOnDisk
      : moduleName;
    return (resolveRequest ?? context.resolveRequest)(context, request, platform);
  };
}

// Expo SDK 54's dev env module overlays dotenv files on top of the CLI env.
// Explicit launchers have already selected and checked their backend settings.
if (process.env.BURROW_METRO_EXPLICIT_ENV === '1') {
  const resolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (context.dev && moduleName === 'expo/virtual/env') {
      return { type: 'sourceFile', filePath: path.join(__dirname, 'scripts/metro-client-env.js') };
    }
    return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
  };
}

module.exports = config;
