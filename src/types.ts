export const DEFAULT_SLIDE_SELECTOR = "[data-html2pptx-slide], [data-slide], section.slide, .slide";

export type RenderMode = "editable" | "hybrid" | "raster";

export type WaitUntil = "load" | "domcontentloaded" | "networkidle";

export interface SlideLayout {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ConvertHtmlToPptxOptions {
  html?: string;
  htmlFilePath?: string;
  outputPath: string;
  baseUrl?: string;
  browserExecutablePath?: string;
  layout?: SlideLayout;
  mode?: RenderMode;
  slideSelector?: string;
  timeoutMs?: number;
  viewport?: ViewportSize;
  waitUntil?: WaitUntil;
}

export interface ConversionResult {
  mode: RenderMode;
  outputPath: string;
  slideCount: number;
  warnings: string[];
}

export interface CssColor {
  alpha: number;
  hex: string;
}

export interface RectPx {
  height: number;
  width: number;
  x: number;
  y: number;
}

export type ExtractedNode =
  | ExtractedImageNode
  | ExtractedRasterNode
  | ExtractedShapeNode
  | ExtractedTextNode;

export interface ExtractedSlide {
  background: CssColor | null;
  captureId: string;
  heightPx: number;
  nodes: ExtractedNode[];
  widthPx: number;
}

export interface ExtractedShapeNode {
  borderColor: CssColor | null;
  borderWidthPx: number;
  fill: CssColor | null;
  kind: "shape";
  radiusPx: number;
  rect: RectPx;
}

export interface ExtractedTextNode {
  align: "center" | "justify" | "left" | "right";
  bold: boolean;
  color: CssColor | null;
  fontFace: string;
  fontSizePx: number;
  italic: boolean;
  kind: "text";
  lineHeightPx: number | null;
  rect: RectPx;
  text: string;
  underline: boolean;
}

export interface ExtractedImageNode {
  captureId: string;
  kind: "image";
  rect: RectPx;
}

export interface ExtractedRasterNode {
  captureId: string;
  kind: "raster";
  rect: RectPx;
}
