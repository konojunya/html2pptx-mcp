import { describe, expect, it } from "vitest";

import { isFullHtmlDocument, normalizeHtmlDocument } from "../src/html.js";

describe("html helpers", () => {
  it("detects full HTML documents", () => {
    expect(isFullHtmlDocument("<!doctype html><html></html>")).toBe(true);
    expect(isFullHtmlDocument("<section class='slide'></section>")).toBe(false);
  });

  it("wraps fragments with the runtime slide style", () => {
    const html = normalizeHtmlDocument("<section class='slide'>Hello</section>", {
      viewport: { height: 720, width: 1280 },
    });

    expect(html).toContain("<!doctype html>");
    expect(html).toContain("--html2pptx-slide-width: 1280px");
    expect(html).toContain("<section class='slide'>Hello</section>");
  });

  it("injects base URLs into full documents", () => {
    const html = normalizeHtmlDocument("<html><head></head><body></body></html>", {
      baseUrl: "file:///tmp/example/",
      viewport: { height: 720, width: 1280 },
    });

    expect(html).toContain('<base href="file:///tmp/example/">');
    expect(html).toContain("data-html2pptx-runtime");
  });
});
