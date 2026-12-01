import { HEX_COLOR_REGEX } from '../constants/ghana';
import { ValidationError } from '../errors/app-errors';

export function isValidHexColor(hex: string): boolean {
  return HEX_COLOR_REGEX.test(hex.trim());
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = hex.trim();
  if (!isValidHexColor(normalized)) {
    throw new ValidationError('Invalid 6-digit hex color', [
      { field: 'color', reason: 'Expected #RRGGBB format' },
    ]);
  }
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

/** Converts validated #RRGGBB hex to shadcn/ui HSL CSS triplet string, e.g. "222.2 47.4% 11.2%" */
export function hexToHslTriplet(hex: string): string {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return `${(h * 360).toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`;
}

/** Computes WCAG 2.2 relative luminance and picks #FFFFFF or #0F172A for >= 4.5:1 contrast. */
export function getAccessibleForegroundHex(backgroundHex: string): '#FFFFFF' | '#0F172A' {
  const { r, g, b } = hexToRgb(backgroundHex);
  const toLinear = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastWithWhite = 1.05 / (lum + 0.05);
  return contrastWithWhite >= 4.5 ? '#FFFFFF' : '#0F172A';
}
