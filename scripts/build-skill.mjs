// Builds the skill from the kit's source: the engine and the command become single files with no dependencies.
// The hand-written texts (SKILL.md, references/, prompts/, examples/) live in skill/state-machines and are not touched.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const OUT = 'skill/state-machines';
rmSync(`${OUT}/scripts`, { recursive: true, force: true });
rmSync(`${OUT}/templates`, { recursive: true, force: true });

const common = { bundle: true, platform: 'node', format: 'esm', target: 'node22', define: { __MACHINES_VERSION__: JSON.stringify(version) }, logLevel: 'warning' };
await build({ ...common, entryPoints: ['src/cli.ts'], outfile: `${OUT}/scripts/machines.mjs` });
await build({ ...common, entryPoints: ['src/index.ts'], outfile: `${OUT}/scripts/lib/index.mjs` });

// Types for whoever writes models in TypeScript (import from scripts/lib/index.mjs with autocomplete)
execSync(`npx tsc --ignoreConfig --declaration --emitDeclarationOnly --noEmit false --skipLibCheck --target ES2022 --module ESNext --moduleResolution Bundler --types node --rootDir src --outDir ${OUT}/scripts/lib/types src/index.ts`, { stdio: 'inherit' });
writeFileSync(`${OUT}/scripts/lib/index.d.mts`, "export * from './types/index';\n");

cpSync('python/machines_driver', `${OUT}/scripts/python/machines_driver`, { recursive: true, filter: s => !s.includes('__pycache__') });
cpSync('templates', `${OUT}/templates`, { recursive: true });
writeFileSync(`${OUT}/VERSION`, version + '\n');
console.log(`skill ${version} built in ${OUT}`);
