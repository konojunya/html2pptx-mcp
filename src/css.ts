import type { CssColor } from "./types.js";

const NAMED_COLORS: Record<string, CssColor> = {
  black: { alpha: 1, hex: "000000" },
  transparent: { alpha: 0, hex: "000000" },
  white: { alpha: 1, hex: "FFFFFF" },
};

export function parseCssColor(value: null | string | undefined): CssColor | null {
  if (!value) return null;

  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "none" || normalized === "currentcolor") {
    return null;
  }

  if (normalized in NAMED_COLORS) {
    return NAMED_COLORS[normalized];
  }

  if (normalized.startsWith("#")) {
    return parseHexColor(normalized);
  }

  if (normalized.startsWith("rgb")) {
    return parseRgbColor(normalized);
  }

  return null;
}

export function colorTransparency(color: CssColor | null): number {
  if (!color) return 100;
  return clamp(Math.round((1 - color.alpha) * 100), 0, 100);
}

export function cssPxToPt(px: number): number {
  return px * 0.75;
}

export function parsePx(value: null | string | undefined): number {
  if (!value) return 0;

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseHexColor(value: string): CssColor | null {
  const hex = value.slice(1);

  if (hex.length === 3 || hex.length === 4) {
    const expanded = hex
      .split("")
      .map((part) => part + part)
      .join("");
    return hexToColor(expanded);
  }

  if (hex.length === 6 || hex.length === 8) {
    return hexToColor(hex);
  }

  return null;
}

function hexToColor(value: string): CssColor | null {
  const rgb = value.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(rgb)) return null;

  const alphaHex = value.slice(6, 8);
  const alpha = alphaHex ? Number.parseInt(alphaHex, 16) / 255 : 1;

  return {
    alpha: clamp(alpha, 0, 1),
    hex: rgb.toUpperCase(),
  };
}

function parseRgbColor(value: string): CssColor | null {
  const match = value.match(/^rgba?\((.*)\)$/);
  if (!match) return null;

  const body = match[1].trim();
  const [rgbPart, alphaPart] = body.split("/").map((part) => part.trim());
  const channels = rgbPart.replaceAll(",", " ").split(/\s+/).filter(Boolean);

  if (channels.length < 3) return null;

  const [r, g, b] = channels.slice(0, 3).map(parseColorChannel);
  const alphaSource = alphaPart ?? channels[3];
  const alpha = alphaSource ? parseAlpha(alphaSource) : 1;

  if ([r, g, b, alpha].some((channel) => !Number.isFinite(channel))) {
    return null;
  }

  return {
    alpha: clamp(alpha, 0, 1),
    hex: [r, g, b]
      .map((channel) => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase(),
  };
}

function parseAlpha(value: string): number {
  if (value.endsWith("%")) {
    return Number.parseFloat(value) / 100;
  }

  return Number.parseFloat(value);
}

function parseColorChannel(value: string): number {
  if (value.endsWith("%")) {
    return (Number.parseFloat(value) / 100) * 255;
  }

  return Number.parseFloat(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
