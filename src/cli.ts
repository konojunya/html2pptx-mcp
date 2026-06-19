#!/usr/bin/env node

import { resolve } from "node:path";

import { Command, InvalidArgumentError } from "commander";

import { convertHtmlToPptx } from "./converter.js";
import type { RenderMode, ViewportSize, WaitUntil } from "./types.js";

const program = new Command();

program
  .name("html2pptx")
  .description("Convert slide-oriented HTML into a PPTX file.")
  .option("--base-url <url>", "Base URL used to resolve relative assets")
  .option("--browser-executable-path <path>", "Optional Chromium executable path")
  .option("--height <inches>", "Slide height in inches", parsePositiveNumber, 7.5)
  .option("--html <html>", "HTML document or fragment to convert")
  .option("-i, --input <path>", "HTML input file")
  .option("--mode <mode>", "editable, hybrid, or raster", parseMode, "hybrid")
  .option("-o, --output <path>", "PPTX output path", defaultOutputPath())
  .option("--selector <selector>", "CSS selector for slide roots")
  .option("--timeout <ms>", "Playwright timeout in milliseconds", parsePositiveInteger)
  .option("--viewport <size>", "Viewport in WIDTHxHEIGHT CSS pixels", parseViewport, {
    height: 720,
    width: 1280,
  })
  .option(
    "--wait-until <state>",
    "load, domcontentloaded, or networkidle",
    parseWaitUntil,
    "networkidle",
  )
  .option("--width <inches>", "Slide width in inches", parsePositiveNumber, 13.333)
  .action(async (options) => {
    const result = await convertHtmlToPptx({
      baseUrl: options.baseUrl,
      browserExecutablePath: options.browserExecutablePath,
      html: options.html,
      htmlFilePath: options.input,
      layout: {
        height: options.height,
        width: options.width,
      },
      mode: options.mode,
      outputPath: resolve(options.output),
      slideSelector: options.selector,
      timeoutMs: options.timeout,
      viewport: options.viewport,
      waitUntil: options.waitUntil,
    });

    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  });

program.parseAsync().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});

function defaultOutputPath(): string {
  const timestamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  return `html2pptx-${timestamp}.pptx`;
}

function parseMode(value: string): RenderMode {
  if (value === "editable" || value === "hybrid" || value === "raster") return value;
  throw new InvalidArgumentError("mode must be editable, hybrid, or raster");
}

function parsePositiveInteger(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new InvalidArgumentError("value must be a positive integer");
  }
  return parsed;
}

function parsePositiveNumber(value: string): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new InvalidArgumentError("value must be a positive number");
  }
  return parsed;
}

function parseViewport(value: string): ViewportSize {
  const match = value.match(/^(\d+)x(\d+)$/i);
  if (!match) {
    throw new InvalidArgumentError("viewport must be formatted as WIDTHxHEIGHT");
  }

  return {
    height: parsePositiveInteger(match[2]),
    width: parsePositiveInteger(match[1]),
  };
}

function parseWaitUntil(value: string): WaitUntil {
  if (value === "load" || value === "domcontentloaded" || value === "networkidle") return value;
  throw new InvalidArgumentError("wait-until must be load, domcontentloaded, or networkidle");
}
