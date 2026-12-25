// What an aura's field draws, for the tests that judge it. Anything they would not read
// correctly is refused, so that a new kind of drawing cannot pass them unseen.

const READABLE = ["circle", "ellipse", "path", "polygon", "polyline"];
const PAINT = ["fill", "stroke", "opacity", "fill-opacity", "stroke-opacity"];

const refuse = (node, why) => {
  throw new Error(`Cannot read <${node.tagName.toLowerCase()}>: ${why}`);
};

const inlinePaint = (node) =>
  /fill|stroke|opacity/.test(node.getAttribute("style") ?? "");

/** The SVG shapes drawn in the field, each carrying its own paint. */
export const drawnShapes = (field) => {
  for (const node of field.children)
    if (node.tagName !== "svg" && !node.matches("[data-ribbon]"))
      refuse(node, "neither a drawing nor a ribbon");
  for (const group of field.querySelectorAll("svg, g:not(defs *)"))
    if (PAINT.some((name) => group.hasAttribute(name)) || inlinePaint(group))
      refuse(group, "paint handed down to its children");
  const shapes = [...field.querySelectorAll("svg *:not(defs, defs *, g)")];
  for (const shape of shapes) {
    if (!READABLE.includes(shape.tagName)) refuse(shape, "not a known shape");
    if (inlinePaint(shape)) refuse(shape, "paint in a style attribute");
  }
  return shapes;
};
