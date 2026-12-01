#!/usr/bin/env node
/**
 * Build the skill package: one self-contained CLI + the instructions that tell
 * an agent how to use it, plus a human README and the license. The output is a
 * directory you can hand to anyone — no node_modules, no repo, no npm publish —
 * and a tarball next to it that is what gets attached to a release.
 *
 *   npm run build:skill
 *     -> skill/focusboard.mjs   checked in, so `npx skills add fqmoon/focusboard`
 *                               installs a working CLI instead of docs only
 *     -> dist/focusboard-skill/{README.md,SKILL.md,focusboard.mjs,board.example.json,LICENSE}
 *     -> dist/focusboard-skill-<version>.tar.gz
 *
 *   npm run check:skill
 *     -> builds to a temp file and fails if skill/focusboard.mjs is stale
 */
import { execFile } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { build } from 'esbuild';

const run = promisify(execFile);

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const name = 'focusboard-skill';
const out = join(dist, name);
const trackedBundle = join(root, 'skill/focusboard.mjs');

const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const repo = 'https://github.com/fqmoon/focusboard';
const tarball = join(dist, `${name}-${pkg.version}.tar.gz`);

// Bundle from source, so the artifact never drifts from what the tests cover.
// The entry keeps its own shebang; esbuild preserves it, a banner would double it.
async function compile(outfile) {
  await build({
    entryPoints: [join(root, 'packages/cli/src/bin.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    minify: true,
    legalComments: 'none',
    define: { 'process.env.FOCUSBOARD_VERSION': JSON.stringify(pkg.version) },
    alias: {
      '@focusboard/core': join(root, 'packages/core/src/index.ts'),
      '@focusboard/svg-render': join(root, 'packages/svg-render/src/index.ts')
    }
  });
  await chmod(outfile, 0o755);
}

async function checkBundle() {
  const temp = await mkdtemp(join(tmpdir(), 'focusboard-skill-'));
  const candidate = join(temp, 'focusboard.mjs');
  try {
    await compile(candidate);
    const [built, tracked] = await Promise.all([
      readFile(candidate),
      readFile(trackedBundle)
    ]);
    if (!built.equals(tracked)) {
      console.error(
        'skill/focusboard.mjs 与源码不一致：先跑 `npm run build:skill`，再把产物一起提交。'
      );
      process.exitCode = 1;
      return;
    }
    console.log('skill/focusboard.mjs 与源码一致');
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function packageSkill() {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  // The repo copy is the one users get from `npx skills add`; the dist copy is
  // what ships in the tarball. Build once so the two cannot disagree.
  await compile(trackedBundle);
  await cp(trackedBundle, join(out, 'focusboard.mjs'));
  await chmod(join(out, 'focusboard.mjs'), 0o755);

  // Version and provenance are injected, so the artifact says where it came from
  // even after it is copied out of the repo.
  const stamp = `focusboard ${pkg.version}`;
  for (const file of ['SKILL.md', 'README.md']) {
    const source = await readFile(join(root, 'skill', file), 'utf8');
    await writeFile(join(out, file), source.replace('<!-- version -->', stamp));
  }

  await cp(join(root, 'skill/board.example.json'), join(out, 'board.example.json'));
  await cp(join(root, 'LICENSE'), join(out, 'LICENSE'));

  // The tarball is the release asset; the directory is what you copy around when
  // you are not packaging. `tar` ships with macOS and Linux, not with node.
  try {
    await execFile('tar', ['-C', dist, '-czf', tarball, name]);
  } catch {
    console.warn(`  未能打包 tarball（找不到 tar），目录仍然可用：dist/${name}/`);
  }

  const size = (await stat(join(out, 'focusboard.mjs'))).size;
  console.log(`${name} ${pkg.version}`);
  console.log(`  focusboard.mjs        ${(size / 1024).toFixed(0)} KB, 单文件、零依赖`);
  console.log(`  SKILL.md              给 agent：三步、写板规则、判断`);
  console.log(`  README.md             给人：装、用、命令、仓库链接`);
  console.log(`  board.example.json    最小板`);
  console.log(`  LICENSE               MIT © 2026 fqmoon`);
}

if (process.argv.includes('--check')) await checkBundle();
else await packageSkill();
