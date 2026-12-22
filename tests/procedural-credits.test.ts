import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import ts from 'typescript';
import { assets } from '../assets-manifest.json';

// Recognise expressions, not strings, comments or type references. The two
// packing utilities handle an existing mesh and own no designs themselves.
const packers = new Set(['mesh-batch.ts', 'circuit-regions.ts']);
function makesArt(file: string, source: string) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  function visit(node: ts.Node): boolean {
    if (ts.isNewExpression(node) || ts.isCallExpression(node)) {
      const id = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name
        : node.expression;
      if (ts.isIdentifier(id)) {
        if (ts.isNewExpression(node) && /^(?:\w+Geometry|\w*Texture|MeshBatch)$/.test(id.text))
          return true;
        if (ts.isCallExpression(node) && ['createCanvas', 'box', 'quad'].includes(id.text))
          return true;
      }
    }
    return ts.forEachChild(node, visit) ?? false;
  }
  return visit(ast);
}

it('credits individual procedural art sources when a generator is split into multiple modules', () => {
  const root = 'src/renderer';
  const entries = new Set(assets.map((a) => a.path));
  const missing: string[] = [];
  for (const name of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const file = join(root, name).replaceAll('\\', '/');
    if (!name.endsWith('.ts') || packers.has(name) || entries.has(file)) continue;
    if (makesArt(file, readFileSync(file, 'utf8'))) missing.push(file);
  }
  expect(missing).toEqual([]);
  expect(entries.size).toBe(assets.length);
});

it('identifies a data texture, a mesh batch and a drawn panel, ignoring mere references', () => {
  for (const code of [
    'new THREE.DataTexture(pixels,64,64)',
    'new MeshBatch()',
    'panel.quad(tint,a,b,c,d)',
  ])
    expect(makesArt('graphic.ts', code)).toBe(true);
  expect(makesArt('art.ts', '// new MeshBatch()\nlet x: THREE.PlaneGeometry;')).toBe(false);
});
