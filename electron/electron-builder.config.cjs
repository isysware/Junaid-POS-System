// Windows release packaging (run from the repository root, after scripts/stage-release.mjs).
// Unsigned x64 NSIS installer; per-user installation, no administrator rights, no auto-start, no auto-update.
const path = require('node:path');
const electronVersion = require('./package.json').devDependencies.electron;
const outputDir = process.env.ERP_RELEASE_OUTPUT || 'release/dist';

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.isysware.tradingerp',
  productName: 'iSysware Trading ERP',
  electronVersion,
  // Use the already installed, checksum-verified Electron runtime instead of downloading it again.
  electronDist: 'node_modules/electron/dist',
  directories: {
    app: 'release/stage/app',
    output: outputDir,
    buildResources: 'electron/assets',
  },
  files: ['**/*'],
  asar: true,
  npmRebuild: false,
  nodeGypRebuild: false,
  buildDependenciesFromSource: false,
  publish: null,
  afterPack: './electron/scripts/after-pack.cjs',
  // Outside app.asar: the backend runs as a separate process and Prisma loads its engines from disk.
  extraResources: [
    { from: 'release/stage/backend', to: 'backend' },
    { from: 'frontend/dist', to: 'frontend/dist' },
  ],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: path.join('electron', 'assets', 'icon.ico'),
    executableName: 'iSysware Trading ERP',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowElevation: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'iSysware Trading ERP',
    uninstallDisplayName: 'iSysware Trading ERP',
    runAfterFinish: true,
    // Business data in %APPDATA%\iSysware Trading ERP is never removed by the uninstaller.
    deleteAppDataOnUninstall: false,
    artifactName: 'iSysware-Trading-ERP-Setup-${version}-${arch}.${ext}',
  },
};
