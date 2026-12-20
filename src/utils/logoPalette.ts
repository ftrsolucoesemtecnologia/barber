export type ThemeMode = 'dark' | 'light';

export interface ExtractedLogoPalette {
  primary: string;
  secondary: string;
  palette: string[];
}

export const DEFAULT_THEME_MODE: ThemeMode = 'dark';
export const DEFAULT_BRAND_PRIMARY = '#f59e0b';
export const DEFAULT_BRAND_SECONDARY = '#b45309';

export function normalizeHexColor(raw?: string | null, fallback = DEFAULT_BRAND_PRIMARY): string {
  const cleaned = String(raw || '').trim();
  const sixMatch = /^#?([0-9a-fA-F]{6})$/.exec(cleaned);
  if (sixMatch) {
    return `#${sixMatch[1].toLowerCase()}`;
  }
  const threeMatch = /^#?([0-9a-fA-F]{3})$/.exec(cleaned);
  if (threeMatch) {
    const [r, g, b] = threeMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHexColor(hex);
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s, l };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const lig = Math.max(0, Math.min(1, l));

  if (sat === 0) {
    const v = Math.round(lig * 255);
    return rgbToHex(v, v, v);
  }

  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const hk = hue / 360;

  const hue2rgb = (tInput: number) => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  return rgbToHex(
    hue2rgb(hk + 1 / 3) * 255,
    hue2rgb(hk) * 255,
    hue2rgb(hk - 1 / 3) * 255
  );
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getRelativeLuminance(hex1);
  const l2 = getRelativeLuminance(hex2);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

export function getContrastTextColor(bgHex: string): '#000000' | '#ffffff' {
  const onBlack = getContrastRatio(bgHex, '#000000');
  const onWhite = getContrastRatio(bgHex, '#ffffff');
  return onBlack >= onWhite ? '#000000' : '#ffffff';
}

export function getAccessibleAccentForBg(
  brandHex: string,
  bgHex: string,
  minRatio = 4.5
): string {
  const norm = normalizeHexColor(brandHex);
  if (getContrastRatio(norm, bgHex) >= minRatio) {
    return norm;
  }
  const { r, g, b } = hexToRgb(norm);
  const { h, s, l } = rgbToHsl(r, g, b);
  const bgIsDark = getRelativeLuminance(bgHex) < 0.3;

  let curL = l;
  for (let i = 0; i < 24; i += 1) {
    curL = bgIsDark ? Math.min(0.92, curL + 0.04) : Math.max(0.14, curL - 0.04);
    const candidate = hslToHex(h, Math.min(0.9, Math.max(s, 0.25)), curL);
    if (getContrastRatio(candidate, bgHex) >= minRatio) {
      return candidate;
    }
  }
  return hslToHex(h, Math.min(0.85, s), bgIsDark ? 0.78 : 0.3);
}

export function deriveSecondaryColor(primaryHex: string): string {
  const { r, g, b } = hexToRgb(primaryHex);
  const { h, s, l } = rgbToHsl(r, g, b);
  if (l > 0.45) {
    return hslToHex(h - 10, Math.min(0.95, s * 1.05), Math.max(0.22, l - 0.16));
  }
  return hslToHex(h + 10, Math.min(0.95, Math.max(0.25, s)), Math.min(0.68, l + 0.16));
}

function colorDistanceSq(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number }
): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
}

interface ColorBucket {
  rSum: number;
  gSum: number;
  bSum: number;
  weight: number;
  count: number;
}

export function extractPaletteFromRgbaPixels(
  pixels: Uint8ClampedArray | number[]
): ExtractedLogoPalette {
  const chromaticBuckets = new Map<string, ColorBucket>();
  const neutralBuckets = new Map<string, ColorBucket>();
  const step = 24;

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const a = pixels[i + 3];
    if (a < 128) continue;

    const { s, l } = rgbToHsl(r, g, b);
    // Skip near-pure white or near-pure black background pixels
    if (l > 0.93 || l < 0.06) continue;

    const br = Math.min(255, Math.floor(r / step) * step + Math.floor(step / 2));
    const bg = Math.min(255, Math.floor(g / step) * step + Math.floor(step / 2));
    const bb = Math.min(255, Math.floor(b / step) * step + Math.floor(step / 2));
    const key = `${br},${bg},${bb}`;

    const isChromatic = s >= 0.16 && l >= 0.1 && l <= 0.88;
    const targetMap = isChromatic ? chromaticBuckets : neutralBuckets;
    const weight = isChromatic ? 1 + s * 2.5 : 1;

    const prev = targetMap.get(key);
    if (prev) {
      prev.rSum += r * weight;
      prev.gSum += g * weight;
      prev.bSum += b * weight;
      prev.weight += weight;
      prev.count += 1;
    } else {
      targetMap.set(key, {
        rSum: r * weight,
        gSum: g * weight,
        bSum: b * weight,
        weight,
        count: 1,
      });
    }
  }

  const sortBuckets = (map: Map<string, ColorBucket>) =>
    Array.from(map.values())
      .map((bucket) => ({
        r: Math.round(bucket.rSum / bucket.weight),
        g: Math.round(bucket.gSum / bucket.weight),
        b: Math.round(bucket.bSum / bucket.weight),
        score: bucket.weight,
      }))
      .sort((a, b) => b.score - a.score);

  const chromaticSorted = sortBuckets(chromaticBuckets);
  const neutralSorted = sortBuckets(neutralBuckets);
  const combined = [...chromaticSorted, ...neutralSorted];

  if (combined.length === 0) {
    return {
      primary: DEFAULT_BRAND_PRIMARY,
      secondary: DEFAULT_BRAND_SECONDARY,
      palette: [DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_SECONDARY],
    };
  }

  const picked: { r: number; g: number; b: number }[] = [];
  const minDistSq = 52 * 52;

  for (const cand of combined) {
    if (picked.length >= 5) break;
    const tooClose = picked.some((p) => colorDistanceSq(p, cand) < minDistSq);
    if (!tooClose) {
      picked.push({ r: cand.r, g: cand.g, b: cand.b });
    }
  }

  if (picked.length === 0) {
    picked.push({ r: combined[0].r, g: combined[0].g, b: combined[0].b });
  }

  const palette = picked.map((c) => rgbToHex(c.r, c.g, c.b));
  const primary = palette[0];
  const secondary = palette[1] || deriveSecondaryColor(primary);

  return {
    primary,
    secondary,
    palette: palette.length >= 2 ? palette : [primary, secondary],
  };
}

export function extractPaletteFromImageSrc(imageSrc: string): Promise<ExtractedLogoPalette> {
  return new Promise((resolve) => {
    if (!imageSrc || typeof document === 'undefined') {
      resolve({
        primary: DEFAULT_BRAND_PRIMARY,
        secondary: DEFAULT_BRAND_SECONDARY,
        palette: [DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_SECONDARY],
      });
      return;
    }

    const img = new Image();
    if (!imageSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            primary: DEFAULT_BRAND_PRIMARY,
            secondary: DEFAULT_BRAND_SECONDARY,
            palette: [DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_SECONDARY],
          });
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const imageData = ctx.getImageData(0, 0, size, size);
        resolve(extractPaletteFromRgbaPixels(imageData.data));
      } catch {
        resolve({
          primary: DEFAULT_BRAND_PRIMARY,
          secondary: DEFAULT_BRAND_SECONDARY,
          palette: [DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_SECONDARY],
        });
      }
    };
    img.onerror = () => {
      resolve({
        primary: DEFAULT_BRAND_PRIMARY,
        secondary: DEFAULT_BRAND_SECONDARY,
        palette: [DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_SECONDARY],
      });
    };
    img.src = imageSrc;
  });
}

export function applyThemeAndPaletteToDocument(params: {
  themeMode: ThemeMode;
  brandPrimary?: string;
  brandSecondary?: string;
}): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = params.themeMode !== 'light';

  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  const primary = normalizeHexColor(params.brandPrimary, DEFAULT_BRAND_PRIMARY);
  const secondary = normalizeHexColor(
    params.brandSecondary,
    deriveSecondaryColor(primary)
  );
  const contrast = getContrastTextColor(primary);
  const { r, g, b } = hexToRgb(primary);
  const { r: sr, g: sg, b: sb } = hexToRgb(secondary);

  const accent = isDark
    ? getAccessibleAccentForBg(primary, '#13151A', 4.5)
    : getAccessibleAccentForBg(primary, '#ffffff', 4.5);

  const accentSoft = isDark
    ? getAccessibleAccentForBg(primary, '#13151A', 5.5)
    : getAccessibleAccentForBg(primary, '#ffffff', 5.2);

  root.style.setProperty('--brand-primary', primary);
  root.style.setProperty('--brand-secondary', secondary);
  root.style.setProperty('--brand-contrast', contrast);
  root.style.setProperty('--brand-accent', accent);
  root.style.setProperty('--brand-accent-soft', accentSoft);
  root.style.setProperty('--brand-soft', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.16 : 0.12})`);
  root.style.setProperty('--brand-soft-hover', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.25 : 0.18})`);
  root.style.setProperty('--brand-border', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.38 : 0.32})`);
  root.style.setProperty('--brand-glow', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.22 : 0.18})`);
  root.style.setProperty('--brand-rgb', `${r}, ${g}, ${b}`);
  root.style.setProperty('--brand-secondary-rgb', `${sr}, ${sg}, ${sb}`);
}
