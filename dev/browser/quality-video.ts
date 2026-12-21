import { execFileSync } from 'node:child_process';
import type { Page } from 'playwright';

export async function captureFrame(page: Page, base: string, frame: number) {
  await page.screenshot({
    path: base + '-' + String(frame).padStart(4, '0') + '.jpg',
    quality: 93,
  });
}

export function encodeVideo(base: string, fps: number) {
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    String(fps),
    '-i',
    base + '-%04d.jpg',
    '-c:v',
    'libx264',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    base + '.mp4',
  ]);
}
