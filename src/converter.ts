import { mkdir, readFile } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { chromium, type Browser, type Page } from "playwright";
import PptxGenModule from "pptxgenjs";

import { colorTransparency, cssPxToPt } from "./css.js";
import { normalizeHtmlDocument } from "./html.js";
import {
  DEFAULT_SLIDE_SELECTOR,
  type ConversionResult,
  type ConvertHtmlToPptxOptions,
  type ExtractedNode,
  type ExtractedSlide,
  type RectPx,
  type RenderMode,
  type SlideLayout,
  type ViewportSize,
} from "./types.js";

const DEFAULT_LAYOUT: SlideLayout = { height: 7.5, width: 13.333 };
const DEFAULT_VIEWPORT: ViewportSize = { height: 720, width: 1280 };
type PptxDeck = InstanceType<typeof PptxGenJS>;
type PptxSlide = ReturnType<PptxDeck["addSlide"]>;
const PptxGenJS = PptxGenModule as unknown as new () => {
  ShapeType: {
    rect: "rect";
    roundRect: "roundRect";
  };
  addSlide: () => {
    addImage: (options: Record<string, unknown>) => void;
    addShape: (shape: string, options: Record<string, unknown>) => void;
    addText: (text: string, options: Record<string, unknown>) => void;
    background: Record<string, unknown>;
  };
  author: string;
  company: string;
  defineLayout: (layout: { height: number; name: string; width: number }) => void;
  layout: string;
  subject: string;
  title: string;
  writeFile: (options: { fileName: string }) => Promise<string>;
};

export async function convertHtmlToPptx(
  options: ConvertHtmlToPptxOptions,
): Promise<ConversionResult> {
  const mode = options.mode ?? "hybrid";
  const layout = options.layout ?? DEFAULT_LAYOUT;
  const viewport = options.viewport ?? DEFAULT_VIEWPORT;
  const outputPath = isAbsolute(options.outputPath)
    ? options.outputPath
    : resolve(process.cwd(), options.outputPath);
  const warnings: string[] = [];
  const { baseUrl, html } = await resolveHtmlInput(options);
  const normalizedHtml = normalizeHtmlDocument(html, {
    baseUrl: options.baseUrl ?? baseUrl,
    slideSelector: options.slideSelector,
    viewport,
  });

  await mkdir(dirname(outputPath), { recursive: true });

  const browser = await launchBrowser(options);
  try {
    const page = await browser.newPage({
      deviceScaleFactor: 1,
      viewport,
    });
    page.setDefaultTimeout(options.timeoutMs ?? 30_000);
    await page.emulateMedia({ media: "screen" });
    await page.setContent(normalizedHtml, {
      waitUntil: options.waitUntil ?? "networkidle",
    });
    await waitForAssets(page);

    const slides = await extractSlides(page, {
      mode,
      slideSelector: options.slideSelector ?? DEFAULT_SLIDE_SELECTOR,
      viewport,
    });

    if (slides.length === 0) {
      throw new Error("No visible slide roots were found in the HTML document.");
    }

    const pptx = new PptxGenJS();
    pptx.author = "html2pptx-mcp";
    pptx.company = "html2pptx-mcp";
    pptx.subject = "Generated from HTML";
    pptx.title = "HTML to PPTX";
    pptx.defineLayout({ height: layout.height, name: "HTML2PPTX", width: layout.width });
    pptx.layout = "HTML2PPTX";

    for (let index = 0; index < slides.length; index += 1) {
      await appendSlide(pptx, page, slides[index], {
        layout,
        mode,
        slideIndex: index,
        warnings,
      });
    }

    await pptx.writeFile({ fileName: outputPath });

    return {
      mode,
      outputPath,
      slideCount: slides.length,
      warnings,
    };
  } finally {
    await browser.close();
  }
}

async function resolveHtmlInput(
  options: ConvertHtmlToPptxOptions,
): Promise<{ baseUrl?: string; html: string }> {
  if (options.html && options.htmlFilePath) {
    throw new Error("Pass either html or htmlFilePath, not both.");
  }

  if (options.html) {
    return { baseUrl: options.baseUrl, html: options.html };
  }

  if (options.htmlFilePath) {
    const filePath = isAbsolute(options.htmlFilePath)
      ? options.htmlFilePath
      : resolve(process.cwd(), options.htmlFilePath);
    const html = await readFile(filePath, "utf8");
    const baseUrl = new URL("./", pathToFileURL(filePath)).href;
    return { baseUrl, html };
  }

  throw new Error("Either html or htmlFilePath is required.");
}

async function launchBrowser(options: ConvertHtmlToPptxOptions): Promise<Browser> {
  try {
    return await chromium.launch({
      executablePath: options.browserExecutablePath,
      headless: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      [
        "Failed to launch Chromium for HTML rendering.",
        "Install the Playwright browser once with: bunx playwright install chromium",
        message,
      ].join("\n"),
    );
  }
}

async function waitForAssets(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if ("fonts" in document) {
      await document.fonts.ready;
    }

    await Promise.all(
      Array.from(document.images).map(async (image) => {
        if (image.complete) return;
        await image.decode().catch(() => undefined);
      }),
    );
  });
}

async function extractSlides(
  page: Page,
  options: { mode: RenderMode; slideSelector: string; viewport: ViewportSize },
): Promise<ExtractedSlide[]> {
  return page.evaluate(({ mode, slideSelector, viewport }) => {
    type BrowserColor = { alpha: number; hex: string };
    type BrowserRect = { height: number; width: number; x: number; y: number };

    let captureCounter = 0;
    const roots = Array.from(document.querySelectorAll<HTMLElement>(slideSelector)).filter(
      isVisibleElement,
    );
    const slideRoots = roots.length > 0 ? roots : [document.body];

    return slideRoots.map((root, slideIndex) => {
      root.setAttribute("data-html2pptx-slide-index", String(slideIndex));
      const rootRect = measureRoot(root, viewport);
      const nodes: unknown[] = [];

      if (mode === "raster") {
        const captureId = assignCaptureId(root);
        return {
          background: pickBackground(root),
          captureId,
          heightPx: rootRect.height,
          nodes,
          widthPx: rootRect.width,
        };
      }

      walk(root, rootRect, nodes, true);

      return {
        background: pickBackground(root),
        captureId: assignCaptureId(root),
        heightPx: rootRect.height,
        nodes,
        widthPx: rootRect.width,
      };
    }) as ExtractedSlide[];

    function walk(
      element: Element,
      rootRect: DOMRect | BrowserRect,
      nodes: unknown[],
      isRoot = false,
    ): void {
      if (!(element instanceof HTMLElement || element instanceof SVGElement)) return;
      if (element.hasAttribute("data-html2pptx-ignore")) return;
      if (!isVisibleElement(element)) return;

      const style = getComputedStyle(element);
      const rect = relativeRect(element.getBoundingClientRect(), rootRect);
      if (!rect || rect.width < 0.5 || rect.height < 0.5) return;

      const shouldRasterize =
        !isRoot &&
        (isIntrinsicRasterElement(element) ||
          (mode === "hybrid" && hasRasterizeHint(element, style)));

      if (shouldRasterize) {
        nodes.push({
          captureId: assignCaptureId(element),
          kind: isIntrinsicRasterElement(element) ? "image" : "raster",
          rect,
        });
        return;
      }

      if (!isRoot) {
        const shape = extractShape(style, rect);
        if (shape) nodes.push(shape);

        const text = extractText(element, style, rect);
        if (text) nodes.push(text);
      }

      for (const child of Array.from(element.children)) {
        walk(child, rootRect, nodes);
      }

      if (!isRoot) {
        collectDirectTextNodes(element, style, rootRect, nodes);
      }
    }

    function assignCaptureId(element: Element): string {
      const existing = element.getAttribute("data-html2pptx-capture-id");
      if (existing) return existing;

      const captureId = `h2p-${captureCounter}`;
      captureCounter += 1;
      element.setAttribute("data-html2pptx-capture-id", captureId);
      return captureId;
    }

    function collectDirectTextNodes(
      element: Element,
      style: CSSStyleDeclaration,
      rootRect: DOMRect | BrowserRect,
      nodes: unknown[],
    ): void {
      if (hasNoVisibleTextChild(element)) return;

      for (const child of Array.from(element.childNodes)) {
        if (child.nodeType !== Node.TEXT_NODE) continue;
        const text = normalizeText(child.textContent ?? "");
        if (!text) continue;

        const range = document.createRange();
        range.selectNodeContents(child);
        const rect = relativeRect(range.getBoundingClientRect(), rootRect);
        range.detach();

        if (!rect || rect.width < 0.5 || rect.height < 0.5) continue;
        nodes.push(extractTextPayload(style, rect, text));
      }
    }

    function extractShape(style: CSSStyleDeclaration, rect: BrowserRect): unknown | null {
      const fill = parseCssColor(style.backgroundColor);
      const borderColor = parseCssColor(style.borderTopColor);
      const borderWidthPx = parsePx(style.borderTopWidth);
      const borderStyle = style.borderTopStyle;
      const hasFill = Boolean(fill && fill.alpha > 0);
      const hasBorder = Boolean(
        borderColor &&
        borderColor.alpha > 0 &&
        borderWidthPx > 0 &&
        borderStyle !== "none" &&
        borderStyle !== "hidden",
      );

      if (!hasFill && !hasBorder) return null;

      return {
        borderColor: hasBorder ? borderColor : null,
        borderWidthPx: hasBorder ? borderWidthPx : 0,
        fill: hasFill ? fill : null,
        kind: "shape",
        radiusPx: parsePx(style.borderTopLeftRadius),
        rect,
      };
    }

    function extractText(
      element: Element,
      style: CSSStyleDeclaration,
      rect: BrowserRect,
    ): unknown | null {
      if (!hasNoVisibleTextChild(element)) return null;

      const text = normalizeText((element as HTMLElement).innerText ?? element.textContent ?? "");
      if (!text) return null;

      const prefix =
        element.tagName.toLowerCase() === "li" && style.listStyleType !== "none" ? "• " : "";
      return extractTextPayload(style, rect, `${prefix}${text}`);
    }

    function extractTextPayload(
      style: CSSStyleDeclaration,
      rect: BrowserRect,
      text: string,
    ): unknown {
      const fontWeight = Number.parseInt(style.fontWeight, 10);
      return {
        align: normalizeAlign(style.textAlign),
        bold: Number.isFinite(fontWeight)
          ? fontWeight >= 600
          : style.fontWeight === "bold" || style.fontWeight === "bolder",
        color: parseCssColor(style.color),
        fontFace: normalizeFontFace(style.fontFamily),
        fontSizePx: parsePx(style.fontSize),
        italic: style.fontStyle === "italic" || style.fontStyle === "oblique",
        kind: "text",
        lineHeightPx: style.lineHeight === "normal" ? null : parsePx(style.lineHeight),
        rect,
        text,
        underline: style.textDecorationLine.includes("underline"),
      };
    }

    function hasNoVisibleTextChild(element: Element): boolean {
      return !Array.from(element.children).some(
        (child) => isVisibleElement(child) && normalizeText(child.textContent ?? ""),
      );
    }

    function hasRasterizeHint(element: Element, style: CSSStyleDeclaration): boolean {
      return (
        element.hasAttribute("data-html2pptx-rasterize") ||
        element.hasAttribute("data-rasterize") ||
        style.transform !== "none" ||
        style.filter !== "none" ||
        style.backdropFilter !== "none" ||
        style.backgroundImage !== "none"
      );
    }

    function isIntrinsicRasterElement(element: Element): boolean {
      return ["canvas", "img", "picture", "svg", "video"].includes(element.tagName.toLowerCase());
    }

    function isVisibleElement(element: Element): boolean {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return false;
      if (Number.parseFloat(style.opacity || "1") <= 0) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    function measureRoot(element: Element, viewport: ViewportSize): BrowserRect {
      if (element === document.body) {
        return {
          height: viewport.height,
          width: viewport.width,
          x: 0,
          y: 0,
        };
      }

      const rect = element.getBoundingClientRect();
      return {
        height: rect.height || viewport.height,
        width: rect.width || viewport.width,
        x: rect.left,
        y: rect.top,
      };
    }

    function normalizeAlign(value: string): "center" | "justify" | "left" | "right" {
      if (value === "center" || value === "right" || value === "justify") return value;
      return "left";
    }

    function normalizeFontFace(value: string): string {
      return value
        .split(",")[0]
        .trim()
        .replace(/^["']|["']$/g, "");
    }

    function normalizeText(value: string): string {
      return value.replace(/\s+/g, " ").trim();
    }

    function parseCssColor(value: string): BrowserColor | null {
      const normalized = value.trim().toLowerCase();
      if (!normalized || normalized === "none" || normalized === "transparent") {
        return null;
      }

      if (normalized.startsWith("#")) {
        const hex = normalized.slice(1);
        if (hex.length === 3) {
          return {
            alpha: 1,
            hex: hex
              .split("")
              .map((part) => part + part)
              .join("")
              .toUpperCase(),
          };
        }
        if (hex.length === 6) return { alpha: 1, hex: hex.toUpperCase() };
      }

      const match = normalized.match(/^rgba?\((.*)\)$/);
      if (!match) return null;

      const [rgbPart, alphaPart] = match[1].split("/").map((part) => part.trim());
      const parts = rgbPart.replaceAll(",", " ").split(/\s+/).filter(Boolean);
      if (parts.length < 3) return null;

      const channels = parts.slice(0, 3).map((part) => Number.parseFloat(part));
      const alphaSource = alphaPart ?? parts[3];
      const alpha = alphaSource
        ? alphaSource.endsWith("%")
          ? Number.parseFloat(alphaSource) / 100
          : Number.parseFloat(alphaSource)
        : 1;

      if ([...channels, alpha].some((channel) => !Number.isFinite(channel))) return null;

      return {
        alpha: Math.min(1, Math.max(0, alpha)),
        hex: channels
          .map((channel) =>
            Math.min(255, Math.max(0, Math.round(channel)))
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")
          .toUpperCase(),
      };
    }

    function parsePx(value: string): number {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : 0;
    }

    function pickBackground(element: Element): BrowserColor | null {
      const rootBackground = parseCssColor(getComputedStyle(element).backgroundColor);
      if (rootBackground && rootBackground.alpha > 0) return rootBackground;

      const bodyBackground = parseCssColor(getComputedStyle(document.body).backgroundColor);
      if (bodyBackground && bodyBackground.alpha > 0) return bodyBackground;

      return { alpha: 1, hex: "FFFFFF" };
    }

    function relativeRect(
      rect: DOMRect | BrowserRect,
      rootRect: DOMRect | BrowserRect,
    ): BrowserRect | null {
      const x = rect.x - rootRect.x;
      const y = rect.y - rootRect.y;
      const right = Math.min(rootRect.width, x + rect.width);
      const bottom = Math.min(rootRect.height, y + rect.height);
      const clippedX = Math.max(0, x);
      const clippedY = Math.max(0, y);
      const width = right - clippedX;
      const height = bottom - clippedY;

      if (width <= 0 || height <= 0) return null;

      return {
        height,
        width,
        x: clippedX,
        y: clippedY,
      };
    }
  }, options);
}

async function appendSlide(
  pptx: PptxDeck,
  page: Page,
  extractedSlide: ExtractedSlide,
  options: {
    layout: SlideLayout;
    mode: RenderMode;
    slideIndex: number;
    warnings: string[];
  },
): Promise<void> {
  const slide = pptx.addSlide();
  const background = extractedSlide.background ?? { alpha: 1, hex: "FFFFFF" };
  slide.background = { color: background.hex, transparency: colorTransparency(background) };

  if (options.mode === "raster") {
    const data = await screenshotCapture(page, extractedSlide.captureId, options.warnings);
    if (data) {
      slide.addImage({
        data,
        h: options.layout.height,
        w: options.layout.width,
        x: 0,
        y: 0,
      });
    }
    return;
  }

  for (const node of extractedSlide.nodes) {
    const rect = toPptxRect(node.rect, extractedSlide, options.layout);
    if (rect.w <= 0.001 || rect.h <= 0.001) continue;

    if (node.kind === "shape") {
      addShape(pptx, slide, node, rect);
      continue;
    }

    if (node.kind === "text") {
      addText(slide, node, rect);
      continue;
    }

    const data = await screenshotCapture(page, node.captureId, options.warnings);
    if (!data) continue;
    slide.addImage({ data, ...rect });
  }
}

function addShape(
  pptx: PptxDeck,
  slide: PptxSlide,
  node: ExtractedNode & { kind: "shape" },
  rect: { h: number; w: number; x: number; y: number },
): void {
  const shapeType = node.radiusPx > 1 ? pptx.ShapeType.roundRect : pptx.ShapeType.rect;
  slide.addShape(shapeType, {
    ...rect,
    fill: node.fill
      ? { color: node.fill.hex, transparency: colorTransparency(node.fill) }
      : { color: "FFFFFF", transparency: 100 },
    line: node.borderColor
      ? {
          color: node.borderColor.hex,
          transparency: colorTransparency(node.borderColor),
          width: Math.max(0.25, node.borderWidthPx * 0.75),
        }
      : { color: "FFFFFF", transparency: 100, width: 0 },
    radius: node.radiusPx > 1 ? 0.15 : 0,
  });
}

function addText(
  slide: PptxSlide,
  node: ExtractedNode & { kind: "text" },
  rect: { h: number; w: number; x: number; y: number },
): void {
  slide.addText(node.text, {
    ...rect,
    align: node.align,
    bold: node.bold,
    color: node.color?.hex ?? "111111",
    fit: "shrink",
    fontFace: node.fontFace || "Aptos",
    fontSize: Math.max(1, cssPxToPt(node.fontSizePx)),
    italic: node.italic,
    lineSpacingMultiple: node.lineHeightPx
      ? Math.max(0.5, node.lineHeightPx / Math.max(1, node.fontSizePx))
      : undefined,
    margin: 0,
    valign: "mid",
  });
}

async function screenshotCapture(
  page: Page,
  captureId: string,
  warnings: string[],
): Promise<string | null> {
  const locator = page.locator(`[data-html2pptx-capture-id="${captureId}"]`).first();
  try {
    const buffer = await locator.screenshot({
      animations: "disabled",
      omitBackground: true,
      type: "png",
    });
    return `data:image/png;base64,${buffer.toString("base64")}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`Failed to screenshot capture ${captureId}: ${message}`);
    return null;
  }
}

function toPptxRect(
  rect: RectPx,
  slide: ExtractedSlide,
  layout: SlideLayout,
): { h: number; w: number; x: number; y: number } {
  return {
    h: (rect.height / slide.heightPx) * layout.height,
    w: (rect.width / slide.widthPx) * layout.width,
    x: (rect.x / slide.widthPx) * layout.width,
    y: (rect.y / slide.heightPx) * layout.height,
  };
}
