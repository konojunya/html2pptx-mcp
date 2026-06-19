#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { convertHtmlToPptx } from "./converter.js";
import { HTML_SLIDE_AUTHORING_GUIDELINES } from "./guidelines.js";
import type { ConvertHtmlToPptxOptions, RenderMode, WaitUntil } from "./types.js";

const server = new McpServer({
  name: "html2pptx-mcp",
  version: "0.1.0",
});

const renderModeSchema = z.enum(["editable", "hybrid", "raster"]);
const waitUntilSchema = z.enum(["load", "domcontentloaded", "networkidle"]);

server.registerTool(
  "convert_html_to_pptx",
  {
    description:
      "Convert slide-oriented HTML into a PPTX file. Use one element per slide, such as section.slide or [data-slide].",
    inputSchema: {
      baseUrl: z
        .string()
        .url()
        .optional()
        .describe("Base URL used to resolve relative assets when html is passed directly."),
      browserExecutablePath: z
        .string()
        .optional()
        .describe("Optional Chromium executable path for Playwright."),
      html: z.string().optional().describe("HTML document or fragment to convert."),
      htmlFilePath: z.string().optional().describe("Path to an HTML file to convert."),
      layout: z
        .object({
          height: z.number().positive().default(7.5),
          width: z.number().positive().default(13.333),
        })
        .optional()
        .describe("PowerPoint slide size in inches."),
      mode: renderModeSchema
        .optional()
        .describe(
          "editable converts DOM to PPTX objects, hybrid rasterizes complex elements, raster screenshots slides.",
        ),
      outputPath: z
        .string()
        .optional()
        .describe("Output PPTX path. Defaults to ./html2pptx-<timestamp>.pptx."),
      slideSelector: z
        .string()
        .optional()
        .describe(
          "CSS selector for slide roots. Defaults to [data-html2pptx-slide], [data-slide], section.slide, .slide.",
        ),
      timeoutMs: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Playwright timeout in milliseconds."),
      viewport: z
        .object({
          height: z.number().int().positive().default(720),
          width: z.number().int().positive().default(1280),
        })
        .optional()
        .describe("Chromium viewport size in CSS pixels."),
      waitUntil: waitUntilSchema.optional().describe("Playwright page load state."),
    },
  },
  async (args) => {
    const outputPath = args.outputPath ?? defaultOutputPath();
    const result = await convertHtmlToPptx({
      baseUrl: args.baseUrl,
      browserExecutablePath: args.browserExecutablePath,
      html: args.html,
      htmlFilePath: args.htmlFilePath,
      layout: args.layout,
      mode: args.mode as RenderMode | undefined,
      outputPath,
      slideSelector: args.slideSelector,
      timeoutMs: args.timeoutMs,
      viewport: args.viewport,
      waitUntil: args.waitUntil as WaitUntil | undefined,
    } satisfies ConvertHtmlToPptxOptions);

    return {
      content: [
        {
          text: JSON.stringify(result, null, 2),
          type: "text",
        },
      ],
    };
  },
);

server.registerPrompt(
  "html_slide_authoring_guidelines",
  {
    description:
      "Guidelines for generating fixed-size HTML that converts cleanly into editable PPTX slides.",
    title: "HTML Slide Authoring Guidelines",
  },
  async () => ({
    description: "Use these constraints before asking an LLM to generate HTML for html2pptx.",
    messages: [
      {
        content: {
          text: HTML_SLIDE_AUTHORING_GUIDELINES,
          type: "text",
        },
        role: "user",
      },
    ],
  }),
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

function defaultOutputPath(): string {
  const timestamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  return `html2pptx-${timestamp}.pptx`;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(message);
  process.exit(1);
});
