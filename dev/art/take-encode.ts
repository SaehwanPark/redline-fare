import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import assert from 'node:assert/strict';

// Stream the original HUD captures to a lossless, constant-rate RGB master.
// No per-frame temporary screenshots outside the time-coded review marks.
export function filmRecorder(dir: string) {
  const master = join(dir, 'master.mov');
  const child = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-nostdin',
      '-n',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-framerate',
      '60',
      '-threads',
      '2',
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'libx264rgb',
      '-preset',
      'fast',
      '-crf',
      '0',
      '-pix_fmt',
      'rgb24',
      '-threads',
      '3',
      '-video_track_timescale',
      '60000',
      master,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const exit = once(child, 'close');
  let count = 0;
  return {
    async write(png: Buffer) {
      if (!child.stdin.write(png)) await once(child.stdin, 'drain');
      count++;
    },
    async close() {
      child.stdin.end();
      const [status] = await exit;
      assert.equal(status, 0, 'lossless recording failed');
    },
    encode() {
      const destination = join(dir, 'drive.mp4');
      execFileSync(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-nostdin',
          '-n',
          '-threads',
          '3',
          '-i',
          master,
          '-f',
          'f32le',
          '-ar',
          '48000',
          '-ac',
          '2',
          '-i',
          join(dir, 'audio.f32'),
          '-map',
          '0:v',
          '-map',
          '1:a',
          '-vf',
          'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
          '-c:v',
          'libx264',
          '-crf',
          '15',
          '-preset',
          'fast',
          '-threads',
          '4',
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-video_track_timescale',
          '60000',
          '-c:a',
          'aac',
          '-b:a',
          '256k',
          '-movflags',
          '+faststart',
          destination,
        ],
        { stdio: 'inherit' },
      );
      const meta = JSON.parse(
        execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'stream=codec_name,width,height,avg_frame_rate,nb_frames,channels,sample_rate,time_base,start_time,duration_ts',
            '-of',
            'json',
            destination,
          ],
          { encoding: 'utf8' },
        ),
      ).streams;
      assert.equal(meta.length, 2);
      const [v, a] = meta;
      assert.equal(v.width, 1280);
      assert.equal(v.height, 720);
      assert.equal(v.avg_frame_rate, '60/1');
      assert.equal(Number(v.nb_frames), count);
      assert.equal(v.time_base, '1/60000');
      assert.equal(Number(v.duration_ts), count * 1000);
      assert.equal(a.channels, 2);
      assert.equal(a.sample_rate, '48000');
      assert.equal(a.time_base, '1/48000');
      assert.equal(Number(a.duration_ts), count * 800);
      assert.equal(Number(v.start_time), 0);
      assert.equal(Number(a.start_time), 0);
      return meta;
    },
  };
}
