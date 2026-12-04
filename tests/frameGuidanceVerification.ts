import { analyzeFrame, AutoCapture, chooseCue, CueSpeaker, MotionFilter, cueFor, lumaFromRgba, type CueId } from '../src/lib/frameGuidance.js';

const W = 320, H = 240;

/** Simulated camera frame: a bright page with lines of text on a dark table. */
export function simulatedFrame(opts: { cx?: number; cy?: number; pw?: number; ph?: number; angle?: number; table?: number; page?: number; blur?: number; noise?: number; text?: boolean } = {}): Uint8ClampedArray {
  const { cx = W / 2, cy = H / 2, pw = 200, ph = 150, angle = 0, table = 40, page = 225, blur = 0, noise = 0, text = true } = opts;
  const a = (angle * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  let out = new Uint8ClampedArray(W * H);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - cx, dy = y - cy;
      const u = dx * cos + dy * sin;     // inverse rotation into page coordinates
      const v = -dx * sin + dy * cos;
      let val = table;
      if (Math.abs(u) <= pw / 2 && Math.abs(v) <= ph / 2) {
        val = page;
        const line = Math.floor((v + ph / 2) / 9);
        if (text && (v + ph / 2) % 9 < 3 && line > 0 && Math.abs(u) < pw / 2 - 14 && ((Math.floor((u + pw / 2) / 5) + line) % 7 !== 0)) val = 55;
      }
      out[y * W + x] = Math.max(0, Math.min(255, val + (noise ? (rnd() - 0.5) * noise : 0)));
    }
  }
  for (let pass = 0; pass < blur; pass++) {
    const src = out; out = new Uint8ClampedArray(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const xx = x + i, yy = y + j;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H) { s += src[yy * W + xx]; n++; }
      }
      out[y * W + x] = s / n;
    }
  }
  return out;
}

export function runFrameGuidanceVerification(): { passed: number; failed: number } {
  let passed = 0, failed = 0;
  const assert = (c: boolean, name: string) => {
    if (c) { console.log(`  ✓ PASS: ${name}`); passed++; } else { console.error(`  ✗ FAIL: ${name}`); failed++; }
  };
  const cue = (f: Uint8ClampedArray, prev?: Uint8ClampedArray): CueId => chooseCue(analyzeFrame(f, W, H, prev ?? f));

  assert(cue(simulatedFrame()) === 'ok', 'a centred, sharp, steady, lit page gives "ok" (and the ok text does not promise a perfect read)');
  assert(!/تمام|ممتاز|مثالي|perfect/i.test(cueFor('ok').ar + cueFor('ok').en), 'the ok message never says perfect');
  assert(/مقدرش أضمن/.test(cueFor('ok').ar), 'the ok message says it cannot promise every word is read');
  assert(cue(simulatedFrame({ pw: 90, ph: 70 })) === 'closer', 'a small page says move closer');
  assert(cue(simulatedFrame({ cx: 40 })) === 'cut_left', 'page running off the left edge is reported on the left');
  assert(cue(simulatedFrame({ cx: 280 })) === 'cut_right', 'page running off the right edge is reported on the right');
  assert(cue(simulatedFrame({ cy: 40 })) === 'cut_top', 'page running off the top is reported at the top');
  assert(cue(simulatedFrame({ cy: 205 })) === 'cut_bottom', 'page running off the bottom is reported at the bottom');
  assert(cue(simulatedFrame({ pw: 400, ph: 300 })) === 'back', 'a page filling the whole frame says move back, not ok');
  assert(cue(simulatedFrame({ angle: 12, pw: 200, ph: 140 })) === 'tilt_cw', 'page turned clockwise says turn the phone clockwise');
  assert(cue(simulatedFrame({ angle: -12, pw: 200, ph: 140 })) === 'tilt_ccw', 'page turned counter-clockwise says turn counter-clockwise');
  assert(cue(simulatedFrame({ angle: 3, pw: 200, ph: 140 })) === 'ok', 'a small tilt is not nagged about');
  assert(cue(simulatedFrame({ table: 10, page: 40 })) === 'dark', 'a dark frame says the light is low');
  assert(cue(simulatedFrame({ table: 210, page: 225, text: false })) === 'no_page', 'a light page on a light table says it cannot see the edges (no false claim)');
  assert(cue(simulatedFrame({ blur: 4 })) === 'blur', 'a blurry page says the picture looks blurry');
  assert(cue(simulatedFrame(), simulatedFrame({ cx: 120, cy: 90, angle: 20 })) === 'steady', 'big change between frames says hold steady');
  assert(chooseCue(null) === 'unavailable', 'no analysis says so honestly');
  assert(cue(simulatedFrame({ noise: 30 })) !== 'unavailable', 'noise does not break the analysis');
  const rgba = new Uint8ClampedArray(4 * 4); rgba.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
  const l = lumaFromRgba(rgba, 2, 2);
  assert(l[3] === 255 && l[0] > 70 && l[0] < 80, 'luma conversion is right');

  const s = new CueSpeaker();
  assert(s.next('closer', 0) === null, 'a cue is not spoken on its first reading');
  assert(s.next('closer', 400) === 'closer', 'a cue is spoken once it holds for two readings');
  assert(s.next('closer', 800) === null, 'the same cue is not repeated at once');
  assert(s.next('closer', 7600) === null, 'a cue that stays is not repeated within 12 seconds');
  assert(s.next('closer', 12400) === 'closer', 'a cue that stays is repeated after 12 seconds');
  s.next('ok', 13000); assert(s.next('ok', 13400) === 'ok', 'ok is said once when reached');
  assert(s.next('ok', 20000) === null, 'ok is not repeated');
  const s2 = new CueSpeaker(); s2.next('dark', 0); s2.setSpeaking(true);
  assert(s2.next('dark', 400) === null, 'nothing is spoken over a cue still being said');
  const s3 = new CueSpeaker(); s3.next('dark', 0); s3.next('closer', 400);
  assert(s3.next('dark', 800) === null, 'a flickering reading does not speak');

  // Motion smoothing + hysteresis (real-phone retune: handheld noise must not nag).
  const mf = new MotionFilter();
  assert(mf.next(9) === false, 'normal handheld noise does not raise the steady cue');
  assert(mf.next(30) === false, 'a single motion spike does not raise the steady cue');
  mf.next(25);
  assert(mf.next(25) === true, 'sustained movement raises the steady cue');
  assert(mf.next(14) === true, 'the cue stays while movement stays above the exit level (no flapping)');
  mf.next(8);
  assert(mf.next(6) === false, 'the cue clears once movement settles below the exit level');
  assert(mf.next(null) === false, 'no previous frame means no motion claim');
  assert(chooseCue(analyzeFrame(simulatedFrame(), W, H), true) === 'steady', 'the smoothed moving state can raise the steady cue');
  assert(chooseCue(analyzeFrame(simulatedFrame({ cx: 120, cy: 90, angle: 20 }), W, H, simulatedFrame()), false) !== 'steady', 'the smoothed calm state keeps the raw motion reading from nagging');

  // Auto-capture: once per steady ok stretch, never on a passing ok frame.
  const ac = new AutoCapture();
  assert(ac.next(true, 0) === false, 'auto-capture does not fire on the first ok frame');
  assert(ac.next(true, 1000) === false, 'auto-capture waits for the ok state to hold');
  assert(ac.next(true, 2100) === true, 'auto-capture fires once the ok state holds');
  assert(ac.next(true, 2600) === false, 'auto-capture does not fire twice for one steady stretch');
  assert(ac.next(false, 3000) === false, 'leaving the ok state resets auto-capture');
  assert(ac.next(true, 3100) === false, 'a new ok stretch starts the hold again');
  assert(ac.next(true, 5200) === true, 'auto-capture fires again for a new steady stretch');
  return { passed, failed };
}
