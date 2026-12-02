// Monta a skill a partir do código-fonte do kit: o motor e o comando viram arquivos únicos sem dependências.
// Os textos escritos à mão (SKILL.md, references/, prompts/) ficam em skill/maquinas-de-estado e não são tocados.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const OUT = 'skill/maquinas-de-estado';
rmSync(`${OUT}/scripts`, { recursive: true, force: true });
rmSync(`${OUT}/templates`, { recursive: true, force: true });

const common = { bundle: true, platform: 'node', format: 'esm', target: 'node22', define: { __MAQUINAS_VERSION__: JSON.stringify(version) }, logLevel: 'warning' };
await build({ ...common, entryPoints: ['src/cli.ts'], outfile: `${OUT}/scripts/maquinas.mjs` });
await build({ ...common, entryPoints: ['src/index.ts'], outfile: `${OUT}/scripts/lib/index.mjs` });

// Tipos para quem escreve modelos em TypeScript (import de scripts/lib/index.mjs com autocompletar)
execSync(`npx tsc --ignoreConfig --declaration --emitDeclarationOnly --noEmit false --skipLibCheck --target ES2022 --module ESNext --moduleResolution Bundler --types node --rootDir src --outDir ${OUT}/scripts/lib/types src/index.ts`, { stdio: 'inherit' });
writeFileSync(`${OUT}/scripts/lib/index.d.mts`, "export * from './types/index';\n");

cpSync('python/maquinas_driver', `${OUT}/scripts/python/maquinas_driver`, { recursive: true, filter: s => !s.includes('__pycache__') });
cpSync('templates', `${OUT}/templates`, { recursive: true });
writeFileSync(`${OUT}/VERSION`, version + '\n');
console.log(`skill ${version} montada em ${OUT}`);
