import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { scenes } from './art-reel-scenes.mjs';

// Only the two strips are drawn here. FFmpeg stacks them above and
// below the two independent, uncropped game captures.
async function install({ logo, font }) {
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 168;
  const ctx = canvas.getContext('2d', { alpha: false });
  const face = new globalThis.FontFace('Figtree', 'url(' + font + ')', { weight: '300 900' });
  globalThis.document.fonts.add(await face.load());
  const mark = new globalThis.Image();
  mark.src = logo;
  await mark.decode();
  const ink = '#fff9ed',
    dim = '#acbac4',
    gold = '#ffce34',
    black = '#10141a';
  function block(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function text(value, x, y, size, weight, color, align = 'left', max = 1280, spacing = 0) {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = weight + ' ' + size + 'px Figtree, "Apple SD Gothic Neo", sans-serif';
    ctx.letterSpacing = spacing + 'px';
    const width = ctx.measureText(value).width;
    if (width > max) throw Error('Label does not fit: ' + value + ' ' + width);
    ctx.fillText(value, x, y);
  }
  function ticks(value, x, y, fontsize, color, w) {
    for (const char of String(value)) {
      const width = /[.:]/.test(char) ? w * 0.55 : w;
      text(char, x + width / 2, y, fontsize, 800, color, 'center');
      x += width;
    }
  }
  function speaker(x, y) {
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.moveTo(x, y - 3);
    ctx.lineTo(x + 4, y - 3);
    ctx.lineTo(x + 9, y - 7);
    ctx.lineTo(x + 9, y + 7);
    ctx.lineTo(x + 4, y + 3);
    ctx.lineTo(x, y + 3);
    ctx.fill();
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.strokeStyle = gold;
    for (const r of [5, 9]) {
      ctx.beginPath();
      ctx.arc(x + 8, y, r, -0.72, 0.72);
      ctx.stroke();
    }
  }
  globalThis.renderTake = ({
    number,
    scene,
    seconds,
    count,
    f,
    at,
    speeds,
    versions,
    diverged,
  }) => {
    block(0, 0, 1280, 168, black);
    ctx.drawImage(mark, 22, 11, 99, 50);
    block(143, 15, 1, 42, '#3a4048');
    text(number + ' / 07', 166, 26, 14, 850, gold, 'left', 65, 0.7);
    text(scene.place, 237, 26, 14, 700, dim, 'left', 420, 1.3);
    text(scene.title, 165, 56, 26, 800, ink);
    const right = diverged ? '같은 입력 · 위치 차이 발생' : '입력과 위치 일치';
    text(right, 928, 31, 16, 700, diverged ? gold : dim, 'right', 254);
    text(
      '120 Hz   /   TICK ' + String(at).padStart(6, '0'),
      928,
      53,
      14,
      650,
      dim,
      'right',
      254,
      0.65,
    );
    block(952, 15, 1, 42, '#3a4048');
    text('60 FPS', 1054, 31, 15, 800, ink, 'right');
    text('F ' + String(f).padStart(3, '0'), 1054, 52, 15, 700, dim, 'right');
    ticks(seconds, 1080, 49, 36, ink, 21);
    for (const [i, v] of versions.entries()) {
      const x = i * 640;
      block(x, 72, 640, 40, i ? '#302b1c' : '#222932');
      block(x + 21, 83, 4, 18, i ? gold : dim);
      text(v, x + 36, 99, 21, 850, i ? gold : ink);
      text(i ? '개선' : '기준', x + 121, 98, 16, 700, i ? gold : dim);
      if (i) {
        speaker(x + 182, 91);
        text('게임 음향', x + 210, 98, 15, 650, gold);
      }
      text(speeds[i].toFixed(1), x + 557, 99, 22, 800, ink, 'right', 93);
      text('km/h', x + 568, 98, 15, 650, dim);
    }
    block(0, 112, 1280, 4, '#414952');
    block(0, 112, Math.round(((f + 1) / count) * 1280), 4, gold);
    for (const [position] of scene.cues.slice(1))
      block(Math.round((position / count) * 1280) - 1, 112, 3, 6, ink);
    const cue = scene.cues.findLastIndex(([n]) => n <= f);
    text('0' + (cue + 1), 22, 149, 18, 800, gold);
    block(58, 131, 2, 20, '#414952');
    text(scene.cues[cue][1], 78, 150, 19, 650, ink, 'left', 961);
    text('CHROME   /   WEBGPU', 1256, 148, 14, 750, dim, 'right', 212, 1.1);
    return canvas.toDataURL('image/png').split(',')[1];
  };
}

export async function slate(browser, id, takes, versions = ['1.26.0', '1.39.0']) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 168 },
    deviceScaleFactor: 1,
  });
  const uri = (type, path) => 'data:' + type + ';base64,' + readFileSync(path).toString('base64');
  await page.evaluate(install, {
    logo: uri('image/svg+xml', 'docs/data/drive/61a/redline-fare.svg'),
    font: uri('font/woff2', 'public/fonts/figtree-latin-wght-normal.woff2'),
  });
  const scene = scenes[id],
    count = takes[0].frames;
  assert.equal(takes[1].frames, count);
  assert.equal(takes[1].input, takes[0].input);
  assert(scene && scene.cues[0][0] === 0 && scene.cues.at(-1)[0] < count);
  const number = String(Object.keys(scenes).indexOf(id) + 1).padStart(2, '0');
  const start = takes[0].rows.findIndex((r, i) =>
    r.position.some((x, k) => x !== takes[1].rows[i].position[k]),
  );
  return {
    async strip(f) {
      const at = takes[0].rows[f].tick;
      assert.equal(takes[1].rows[f].tick, at);
      const seconds =
        '00:' +
        String(Math.floor(f / 60)).padStart(2, '0') +
        '.' +
        String(Math.round(((f % 60) * 1000) / 60)).padStart(3, '0');
      const view = {
        number,
        scene,
        seconds,
        count,
        f,
        at,
        speeds: takes.map((t) => t.rows[f].speed),
        versions,
        diverged: start !== -1 && f >= start,
      };
      const image = await page.evaluate((args) => globalThis.renderTake(args), view);
      return Buffer.from(image, 'base64');
    },
    close() {
      return page.close();
    },
  };
}
