export const HTML_SLIDE_AUTHORING_GUIDELINES = `Generate fixed-size HTML slides for conversion to PowerPoint.

Core contract:
- Treat each slide as a fixed 16:9 canvas, normally 1280x720 CSS pixels.
- Use one slide root per PowerPoint slide: [data-html2pptx-slide], [data-slide], section.slide, or .slide.
- Prefer semantic HTML plus explicit layout regions over raw PowerPoint-like instructions.
- Keep primary content editable: text as real text, simple panels as boxes, images as img/svg/canvas only when needed.

PPTX-oriented layout rules:
- Use a safe area. Keep primary content at least 64px from slide edges unless the element is a full-bleed background.
- Keep visual margins balanced. Avoid pushing major panels hard against only one edge.
- Reserve named regions before placing content, such as left column, right panel, header, footer, chart area, and note area.
- Use grid or flex for primary content. Use absolute positioning only when the frame is explicitly reserved.
- Do not overlap primary text, headings, cards, charts, or panels. Overlap only when it is an intentional decoration.
- If decorative overlap is intentional, isolate it in a small element and consider data-html2pptx-rasterize for that element.
- Leave visible gutters between neighboring regions. A useful default is 32-64px between columns and 64-96px at the slide edge.
- Keep text boxes within stable bounds. Do not rely on CSS auto height for long text that may overflow after conversion.
- Prefer shortening copy, splitting a slide, or changing the layout over shrinking text below readable sizes.
- Avoid CSS transforms, filters, shadows, gradients, and pseudo-element-only content for important editable objects.
- Mark complex visual blocks with data-html2pptx-rasterize when exact visual fidelity is more important than editability.

Before returning HTML, check:
- No accidental overlap.
- No important content touches the slide edge.
- Left and right margins look balanced.
- Text fits its container at the target viewport.
- Decoration is visually separate from primary content.`;
