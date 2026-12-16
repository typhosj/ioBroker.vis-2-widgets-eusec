const { cpSync, existsSync, mkdirSync, rmSync, statSync } = require('node:fs');
const { execSync } = require('node:child_process');

const adapterName = require('./package.json').name.replace('iobroker.', '');
const srcTs = `${__dirname}/src-widgets-ts/`;
const widgetTarget = `${__dirname}/widgets/${adapterName}`;

// npm is npm.cmd on Windows, which only runs through a shell. One command string, because Node 24
// deprecates an argument array together with `shell: true` (DEP0190). Every argument below is a
// fixed literal, never user input.
const npm = (args, cwd) => execSync(`npm ${args.join(' ')}`, { cwd, stdio: 'inherit' });

rmSync(`${srcTs}build`, { recursive: true, force: true });
rmSync(widgetTarget, { recursive: true, force: true });

// `ci`, not `install`: the bundle is committed, and `install` may resolve newer patch versions
// than the lockfile pins, so a cold machine would build different bytes from the same commit.
// Again whenever the lockfile is newer than the installed tree (a merged Dependabot bump): npm
// writes node_modules/.package-lock.json at the end of every install.
const installed = `${srcTs}node_modules/.package-lock.json`;
const lockfile = `${srcTs}package-lock.json`;
if (!existsSync(installed) || (existsSync(lockfile) && statSync(lockfile).mtimeMs > statSync(installed).mtimeMs)) {
    npm([existsSync(lockfile) ? 'ci' : 'install'], srcTs);
}
npm(['run', 'build'], srcTs);

mkdirSync(widgetTarget, { recursive: true });
for (const file of ['customWidgets.js', 'customWidgets.ssr.js', 'mf-stats.json']) {
    if (existsSync(`${srcTs}build/${file}`)) {
        cpSync(`${srcTs}build/${file}`, `${widgetTarget}/${file}`);
    }
}
if (existsSync(`${srcTs}build/assets`)) {
    cpSync(`${srcTs}build/assets`, `${widgetTarget}/assets`, { recursive: true });
}
