import { describe, expect, it } from "vitest";

import { colorTransparency, cssPxToPt, parseCssColor, parsePx } from "../src/css.js";

describe("css helpers", () => {
  it("parses hex colors", () => {
    expect(parseCssColor("#0af")).toEqual({ alpha: 1, hex: "00AAFF" });
    expect(parseCssColor("#11223380")).toEqual({ alpha: 128 / 255, hex: "112233" });
  });

  it("parses rgb and rgba colors", () => {
    expect(parseCssColor("rgb(17, 34, 51)")).toEqual({ alpha: 1, hex: "112233" });
    expect(parseCssColor("rgba(17, 34, 51, 0.25)")).toEqual({
      alpha: 0.25,
      hex: "112233",
    });
    expect(parseCssColor("rgb(100% 0% 50% / 50%)")).toEqual({
      alpha: 0.5,
      hex: "FF0080",
    });
  });

  it("converts alpha to pptx transparency", () => {
    expect(colorTransparency({ alpha: 1, hex: "FFFFFF" })).toBe(0);
    expect(colorTransparency({ alpha: 0.25, hex: "FFFFFF" })).toBe(75);
    expect(colorTransparency(null)).toBe(100);
  });

  it("parses CSS units used by the converter", () => {
    expect(cssPxToPt(16)).toBe(12);
    expect(parsePx("24px")).toBe(24);
    expect(parsePx("normal")).toBe(0);
  });
});
