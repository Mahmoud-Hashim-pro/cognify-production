/**
 * Live framing help for photographing a page. Free and on-device: it only looks at a small
 * grey copy of the camera frame. It reports what it can measure (light, shake, page edges cut
 * off, distance, tilt, sharpness) and says plainly when it cannot tell. It never says the page
 * is perfect. Most thresholds were tuned on simulated frames and still need checking on a real
 * phone; the motion threshold was retuned from real-phone feedback (see THRESHOLDS.motion).
 */

export interface PageBox { x0: number; y0: number; x1: number; y1: number }

export interface FrameReport {
  w: number;
  h: number;
  meanLuma: number;
  /** Mean luma inside the detected page box, null when no page was found. */
  pageLuma: number | null;
  saturatedFrac: number;
  /** Variance of the Laplacian inside the page box (or the whole frame when no page found). */
  sharpness: number;
  /** Mean absolute change from the previous frame, 0 to 255. null with no previous frame. */
  motion: number | null;
  page: {
    found: boolean;
    box: PageBox | null;
    coverage: number;
    touches: { left: boolean; right: boolean; top: boolean; bottom: boolean };
    /** Degrees, positive when the page looks turned clockwise. null when it cannot be measured. */
    angleDeg: number | null;
  };
}

export type CueId =
  | 'unavailable' | 'dark' | 'steady' | 'glare' | 'no_page'
  | 'cut_left' | 'cut_right' | 'cut_top' | 'cut_bottom'
  | 'closer' | 'back' | 'tilt_cw' | 'tilt_ccw' | 'blur' | 'ok';

export interface Cue { id: CueId; ar: string; en: string }

const CUES: Record<CueId, { ar: string; en: string }> = {
  unavailable: {
    ar: 'مش قادر أحلل الصورة على الجهاز ده. صوّري عادي، وبعدين اسمعي القراءة وشوفي لو الصفحة كاملة.',
    en: 'I cannot analyse the picture on this device. Take the photo as usual, then listen to the reading to check the page is complete.',
  },
  dark: { ar: 'الإضاءة ضعيفة. قرّبي الصفحة من نور أو شغّلي نور الغرفة.', en: 'The light is low. Move to more light.' },
  steady: { ar: 'الموبايل بيتحرك. ثبّتيه.', en: 'The phone is moving. Hold it steady.' },
  glare: { ar: 'فيه لمعان على الورقة. غيّري زاوية الموبايل شوية.', en: 'There is glare on the page. Change the angle a little.' },
  no_page: {
    ar: 'مش شايف حدود الصفحة. لو الورقة على سطح فاتح زيها، حطيها على سطح غامق.',
    en: 'I cannot see the page edges. If the page is on a light surface, put it on a dark one.',
  },
  cut_left: { ar: 'الصفحة طالعة برا الصورة من ناحية الشمال. حرّكي الموبايل ناحية الشمال.', en: 'The page runs off the left side. Move the phone left.' },
  cut_right: { ar: 'الصفحة طالعة برا الصورة من ناحية اليمين. حرّكي الموبايل ناحية اليمين.', en: 'The page runs off the right side. Move the phone right.' },
  cut_top: { ar: 'الصفحة طالعة برا الصورة من فوق. حرّكي الموبايل لقدام.', en: 'The page runs off the top. Move the phone forward.' },
  cut_bottom: { ar: 'الصفحة طالعة برا الصورة من تحت. حرّكي الموبايل لورا.', en: 'The page runs off the bottom. Move the phone back.' },
  closer: { ar: 'الصفحة صغيرة في الصورة. قرّبي الموبايل منها.', en: 'The page looks small. Move the phone closer.' },
  back: { ar: 'الصورة كلها فاتحة ومش شايف حواف الصفحة. بعّدي الموبايل شوية.', en: 'The whole picture is bright and I cannot see the page edges. Move the phone back a little.' },
  tilt_cw: { ar: 'الصفحة شكلها مايلة. لفّي الموبايل شوية في اتجاه عقارب الساعة.', en: 'The page looks tilted. Turn the phone a little clockwise.' },
  tilt_ccw: { ar: 'الصفحة شكلها مايلة. لفّي الموبايل شوية عكس عقارب الساعة.', en: 'The page looks tilted. Turn the phone a little counter-clockwise.' },
  blur: { ar: 'الصورة شكلها مش واضحة. ثبّتي واستني ثانية لحد ما الكاميرا تضبط.', en: 'The picture looks blurry. Hold still a second for the camera to focus.' },
  ok: {
    ar: 'مش شايف مشكلة في الإضاءة أو الحجم أو الثبات. ممكن تصوّري. أنا مقدرش أضمن إن الكلام هيتقرا كله.',
    en: 'I see no problem with light, size or steadiness. You can take the photo. I cannot promise every word will be read.',
  },
};

export function cueFor(id: CueId): Cue { return { id, ...CUES[id] }; }

/** Grey copy of RGBA pixel data. */
export function lumaFromRgba(rgba: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
  }
  return out;
}

function otsu(luma: Uint8ClampedArray): { t: number; eta: number; darkMean: number; brightMean: number } {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < luma.length; i++) hist[luma[i]]++;
  const total = luma.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let wB = 0, sumB = 0, best = -1, bestT = 0;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; bestT = t; }
  }
  const mean = sumAll / total;
  let varTotal = 0;
  for (let i = 0; i < 256; i++) varTotal += hist[i] * (i - mean) * (i - mean);
  const eta = varTotal > 0 ? best / varTotal : 0;
  let nB = 0, sB = 0, nF = 0, sF = 0;
  for (let i = 0; i < 256; i++) {
    if (i <= bestT) { nB += hist[i]; sB += i * hist[i]; } else { nF += hist[i]; sF += i * hist[i]; }
  }
  return { t: bestT, eta, darkMean: nB ? sB / nB : 0, brightMean: nF ? sF / nF : 0 };
}

function laplacianVariance(luma: Uint8ClampedArray, w: number, h: number, box: PageBox): number {
  let n = 0, sum = 0, sumSq = 0;
  const x0 = Math.max(1, box.x0), x1 = Math.min(w - 2, box.x1);
  const y0 = Math.max(1, box.y0), y1 = Math.min(h - 2, box.y1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      const v = 4 * luma[i] - luma[i - 1] - luma[i + 1] - luma[i - w] - luma[i + w];
      n++; sum += v; sumSq += v * v;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

function fitSlope(points: Array<[number, number]>): number | null {
  if (points.length < 8) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, y] of points) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const n = points.length;
  const d = n * sxx - sx * sx;
  return d === 0 ? null : (n * sxy - sx * sy) / d;
}

export function analyzeFrame(luma: Uint8ClampedArray, w: number, h: number, prev?: Uint8ClampedArray | null): FrameReport {
  let sum = 0, sat = 0;
  for (let i = 0; i < luma.length; i++) { sum += luma[i]; if (luma[i] >= 250) sat++; }
  const meanLuma = sum / luma.length;
  const saturatedFrac = sat / luma.length;

  let motion: number | null = null;
  if (prev && prev.length === luma.length) {
    let d = 0;
    for (let i = 0; i < luma.length; i++) d += Math.abs(luma[i] - prev[i]);
    motion = d / luma.length;
  }

  const none = { found: false, box: null, coverage: 0, touches: { left: false, right: false, top: false, bottom: false }, angleDeg: null as number | null };
  const o = otsu(luma);
  let page = none;
  const mask = new Uint8Array(luma.length);
  let brightCount = 0;
  for (let i = 0; i < luma.length; i++) { if (luma[i] > o.t) { mask[i] = 1; brightCount++; } }
  const brightFrac = brightCount / luma.length;
  const separated = o.eta > 0.4 && o.brightMean - o.darkMean > 30 && brightFrac > 0.04 && brightFrac < 0.985;
  if (separated) {
    const colCount = new Array(w).fill(0);
    const rowCount = new Array(h).fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { colCount[x]++; rowCount[y]++; }
    let x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1;
    while (x0 < w - 1 && colCount[x0] < 0.05 * h) x0++;
    while (x1 > 0 && colCount[x1] < 0.05 * h) x1--;
    while (y0 < h - 1 && rowCount[y0] < 0.05 * w) y0++;
    while (y1 > 0 && rowCount[y1] < 0.05 * w) y1--;
    if (x1 > x0 && y1 > y0) {
      const box = { x0, y0, x1, y1 };
      const coverage = ((x1 - x0 + 1) * (y1 - y0 + 1)) / (w * h);
      const band = 3;
      const frac = (xa: number, xb: number, ya: number, yb: number) => {
        let c = 0, n = 0;
        for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { n++; if (mask[y * w + x]) c++; }
        return n ? c / n : 0;
      };
      const touches = {
        left: frac(0, band - 1, 0, h - 1) > 0.3,
        right: frac(w - band, w - 1, 0, h - 1) > 0.3,
        top: frac(0, w - 1, 0, band - 1) > 0.3,
        bottom: frac(0, w - 1, h - band, h - 1) > 0.3,
      };
      // Tilt from the top and bottom edges of the bright area, away from the corners.
      const xs0 = Math.round(x0 + 0.2 * (x1 - x0)), xs1 = Math.round(x1 - 0.2 * (x1 - x0));
      const topPts: Array<[number, number]> = [];
      const botPts: Array<[number, number]> = [];
      for (let x = xs0; x <= xs1; x++) {
        let yt = -1, yb = -1;
        for (let y = 0; y < h - 2; y++) { if (mask[y * w + x] && mask[(y + 1) * w + x] && mask[(y + 2) * w + x]) { yt = y; break; } }
        for (let y = h - 1; y >= 2; y--) { if (mask[y * w + x] && mask[(y - 1) * w + x] && mask[(y - 2) * w + x]) { yb = y; break; } }
        if (yt > 0) topPts.push([x, yt]);
        if (yb >= 0 && yb < h - 1) botPts.push([x, yb]);
      }
      const slopes: number[] = [];
      if (!touches.top) { const s = fitSlope(topPts); if (s !== null) slopes.push(s); }
      if (!touches.bottom) { const s = fitSlope(botPts); if (s !== null) slopes.push(s); }
      const angleDeg = slopes.length ? (Math.atan(slopes.reduce((a, b) => a + b, 0) / slopes.length) * 180) / Math.PI : null;
      page = { found: true, box, coverage, touches, angleDeg };
    }
  }

  const sharpBox = page.box ?? { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  const sharpness = laplacianVariance(luma, w, h, sharpBox);
  let pageLuma: number | null = null;
  if (page.box) {
    let ps = 0, pn = 0;
    for (let y = page.box.y0; y <= page.box.y1; y++) for (let x = page.box.x0; x <= page.box.x1; x++) { ps += luma[y * w + x]; pn++; }
    pageLuma = pn ? ps / pn : null;
  }
  return { w, h, meanLuma, pageLuma, saturatedFrac, sharpness, motion, page };
}

export const THRESHOLDS = {
  dark: 55,
  // Motion: raised from 10 after real-phone feedback (a held phone hovers around
  // 6-14 from sensor noise and autofocus breathing and nagged constantly). The
  // MotionFilter below adds hysteresis: movement is flagged above `motion` and
  // cleared only below `motionExit`.
  motion: 18,
  motionExit: 12,
  glare: 0.3,
  closer: 0.22,
  tooClose: 0.97,
  tiltDeg: 10,
  blur: 20,
};
// Guidance strictness was relaxed after real-phone feedback: the ok state must
// be reachable with a normally held phone, or auto-capture never fires and the
// cues nag. The steady/dark readings stay strict; framing tolerances are humane.

/** The one most useful cue for this frame, in priority order. */
export function chooseCue(r: FrameReport | null, moving?: boolean): CueId {
  if (!r) return 'unavailable';
  if ((r.pageLuma ?? r.meanLuma) < THRESHOLDS.dark) return 'dark';
  const isMoving = moving ?? (r.motion !== null && r.motion > THRESHOLDS.motion);
  if (isMoving) return 'steady';
  // Glare means bright spots on an otherwise dimmer page. A page that is
  // uniformly paper-white is well lit, not glaring - do not nag about it.
  if (r.saturatedFrac > THRESHOLDS.glare && r.page.found && (r.pageLuma ?? r.meanLuma) < 200) return 'glare';
  if (!r.page.found) return 'no_page';
  const t = r.page.touches;
  const touchCount = Number(t.left) + Number(t.right) + Number(t.top) + Number(t.bottom);
  if (touchCount === 4 || r.page.coverage > THRESHOLDS.tooClose) return 'back';
  if (t.left) return 'cut_left';
  if (t.right) return 'cut_right';
  if (t.top) return 'cut_top';
  if (t.bottom) return 'cut_bottom';
  if (r.page.coverage < THRESHOLDS.closer) return 'closer';
  if (r.page.angleDeg !== null && Math.abs(r.page.angleDeg) > THRESHOLDS.tiltDeg) {
    return r.page.angleDeg > 0 ? 'tilt_cw' : 'tilt_ccw';
  }
  if (r.sharpness < THRESHOLDS.blur) return 'blur';
  return 'ok';
}

/**
 * Smooths the raw per-frame motion reading before it may raise the steady cue.
 * An exponential moving average damps single-frame spikes (autofocus, lighting
 * flicker), and hysteresis keeps the state from flapping: flagged above
 * THRESHOLDS.motion, cleared only below THRESHOLDS.motionExit.
 */
export class MotionFilter {
  private ema: number | null = null;
  private moving = false;

  /** Feed the frame's motion value (null when there is no previous frame); get the smoothed moving decision. */
  next(motion: number | null): boolean {
    if (motion === null) { this.ema = null; this.moving = false; return false; }
    this.ema = this.ema === null ? motion : 0.35 * motion + 0.65 * this.ema;
    if (!this.moving && this.ema > THRESHOLDS.motion) this.moving = true;
    else if (this.moving && this.ema < THRESHOLDS.motionExit) this.moving = false;
    return this.moving;
  }

  reset(): void { this.ema = null; this.moving = false; }
}

/** A cue that persists is repeated at most this often (milliseconds). */
export const CUE_REPEAT_MS = 12000;

/** How long the ok state must hold before the guided camera photographs by itself. */
export const AUTO_CAPTURE_HOLD_MS = 2000;

/**
 * Auto-capture for the guided camera: fires once after the ok state holds for
 * AUTO_CAPTURE_HOLD_MS, then latches until the framing leaves ok, so it never
 * photographs twice for one steady stretch. The manual button always remains.
 */
export class AutoCapture {
  private okSince: number | null = null;
  private fired = false;

  /** Feed whether this frame's cue is ok; returns true exactly once per steady ok stretch. */
  next(isOk: boolean, nowMs: number): boolean {
    if (!isOk) { this.okSince = null; this.fired = false; return false; }
    if (this.fired) return false;
    if (this.okSince === null) { this.okSince = nowMs; return false; }
    if (nowMs - this.okSince >= AUTO_CAPTURE_HOLD_MS) { this.fired = true; return true; }
    return false;
  }

  reset(): void { this.okSince = null; this.fired = false; }
}

/**
 * Decides when to speak. A new cue must hold for two readings in a row (no flicker), a cue that
 * stays is repeated at most every 12 seconds, "ok" is said once per time it is reached, and
 * nothing is spoken while the last cue is still being said.
 */
export class CueSpeaker {
  private candidate: CueId | null = null;
  private candidateCount = 0;
  private lastSpoken: CueId | null = null;
  private lastSpokenAt = 0;
  private speaking = false;

  setSpeaking(v: boolean): void { this.speaking = v; }
  reset(): void { this.candidate = null; this.candidateCount = 0; this.lastSpoken = null; this.lastSpokenAt = 0; this.speaking = false; }

  /** Returns the cue to speak now, or null. */
  next(id: CueId, nowMs: number): CueId | null {
    if (id === this.candidate) this.candidateCount++; else { this.candidate = id; this.candidateCount = 1; }
    if (this.candidateCount < 2) return null;
    if (this.speaking) return null;
    if (id !== this.lastSpoken) {
      this.lastSpoken = id; this.lastSpokenAt = nowMs;
      return id;
    }
    if (id === 'ok' || id === 'unavailable') return null;
    if (nowMs - this.lastSpokenAt >= CUE_REPEAT_MS) { this.lastSpokenAt = nowMs; return id; }
    return null;
  }
}
