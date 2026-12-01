import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { lint, type Board } from '@focusboard/core';
import type { Issue } from '@focusboard/core';
import { paletteOf, toSVG } from '@focusboard/svg-render';

export interface SubmitResult {
  errors: Issue[];
  warnings: Issue[];
  info: Issue[];
  rendered: boolean;
  wrote: string[];
}

const page = (svg: string, background: string): string => `<!doctype html>
<meta charset="utf-8">
<title>focusboard</title>
<style>
  html, body { margin: 0; height: 100%; background: ${background}; }
  body { display: grid; place-items: center; }
  svg { max-width: 100vw; max-height: 100vh; height: auto; }
</style>
${svg}
`;

/**
 * Submit a board: lint, then render. Nothing is written while errors stand, so
 * a broken submission leaves the previous page alone.
 */
export async function runSubmit(
  input: unknown,
  out: string,
  withPage: boolean
): Promise<SubmitResult> {
  const { errors, warnings, info } = lint(input);

  if (errors.length > 0) {
    return { errors, warnings, info, rendered: false, wrote: [] };
  }

  const board = input as Board;
  const svg = toSVG(board);
  const dir = resolve(out);
  await mkdir(dir, { recursive: true });

  const svgPath = join(dir, 'board.svg');
  await writeFile(svgPath, svg);
  const wrote = [svgPath];

  if (withPage) {
    const htmlPath = join(dir, 'index.html');
    await writeFile(htmlPath, page(svg, paletteOf(board.theme).background));
    wrote.push(htmlPath);
  }

  return { errors, warnings, info, rendered: true, wrote };
}
