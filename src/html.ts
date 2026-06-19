import { DEFAULT_SLIDE_SELECTOR, type ViewportSize } from "./types.js";

export function normalizeHtmlDocument(
  html: string,
  options: { baseUrl?: string; slideSelector?: string; viewport: ViewportSize },
): string {
  const headPayload = [
    options.baseUrl ? `<base href="${escapeAttribute(options.baseUrl)}">` : "",
    `<style data-html2pptx-runtime>
      :root {
        --html2pptx-slide-width: ${options.viewport.width}px;
        --html2pptx-slide-height: ${options.viewport.height}px;
      }
      html, body {
        margin: 0;
        padding: 0;
      }
      body {
        background: #fff;
      }
      *, *::before, *::after {
        box-sizing: border-box;
      }
      :where(${options.slideSelector ?? DEFAULT_SLIDE_SELECTOR}) {
        width: var(--html2pptx-slide-width);
        height: var(--html2pptx-slide-height);
        overflow: hidden;
        position: relative;
      }
    </style>`,
  ]
    .filter(Boolean)
    .join("\n");

  if (isFullHtmlDocument(html)) {
    if (/<head\b[^>]*>/i.test(html)) {
      return html.replace(/<head\b[^>]*>/i, (match) => `${match}\n${headPayload}`);
    }

    return html.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${headPayload}</head>`);
  }

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    ${headPayload}
  </head>
  <body>
    ${html}
  </body>
</html>`;
}

export function isFullHtmlDocument(html: string): boolean {
  return /^\s*<!doctype html/i.test(html) || /<html\b/i.test(html);
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
