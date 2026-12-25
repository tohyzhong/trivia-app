// The browser side of the UI audit (see ui-audit.mjs for the terms). These functions are
// serialised into the page (see PAGE_SOURCE), so they reference only each other, the PAGE
// constants and browser globals.
const PAGE = {
  skip: ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD"],
  control: "button, input, select, textarea, [role=button]",
  spacing: [
    "margin-top",
    "margin-bottom",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "row-gap",
    "column-gap"
  ],
  padding: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  sides: ["Top", "Right", "Bottom", "Left"]
};

function bounds(r) {
  return { l: r.left, t: r.top, r: r.right, b: r.bottom };
}

function union(a, b) {
  if (!a || !b) return a ?? b;
  return {
    l: Math.min(a.l, b.l),
    t: Math.min(a.t, b.t),
    r: Math.max(a.r, b.r),
    b: Math.max(a.b, b.b)
  };
}

function segment(el) {
  const testId = el.getAttribute("data-testid");
  if (testId) return `[data-testid="${testId}"]`;
  if (el.id) return `#${CSS.escape(el.id)}`;
  let part = el.tagName.toLowerCase();
  if (el.classList[0]) part += `.${CSS.escape(el.classList[0])}`;
  const same = [...el.parentElement.children].filter(
    (other) => other.tagName === el.tagName
  );
  return same.length > 1
    ? `${part}:nth-of-type(${same.indexOf(el) + 1})`
    : part;
}

function selectorOf(el) {
  const parts = [];
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    parts.unshift(segment(n));
    if (/^[#[]/.test(parts[0])) break;
  }
  return parts.join(" > ");
}

function spacingOf(el, cs) {
  const values = {};
  for (const name of PAGE.spacing) values[name] = parseFloat(cs[name]);
  const styleMap = el.computedStyleMap();
  for (const name of ["margin-left", "margin-right"]) {
    const value = styleMap.get(name); // a keyword for auto; getComputedStyle resolves it
    if (value.unit === "px") values[name] = value.value;
  }
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v > 0));
}

function isDecorated(cs) {
  const border = PAGE.sides.some(
    (side) =>
      parseFloat(cs[`border${side}Width`]) > 0 &&
      cs[`border${side}Style`] !== "none"
  );
  return (
    border ||
    cs.backgroundColor !== "rgba(0, 0, 0, 0)" ||
    cs.backgroundImage !== "none" ||
    cs.boxShadow !== "none"
  );
}

// A text node or an element (a picture); nothing without a size has a box.
function shownBox(domNode) {
  const range = document.createRange();
  range.selectNode(domNode);
  const rect = range.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? bounds(rect) : null;
}

function isHidden(el, cs) {
  return (
    PAGE.skip.includes(el.tagName) ||
    // the screen-reader-only pattern clips the element to nothing: nobody can see it
    cs.clipPath === "inset(50%)" ||
    (el instanceof SVGElement && !shownBox(el)) ||
    cs.display === "none" ||
    cs.visibility === "hidden" ||
    cs.opacity === "0"
  );
}

// Text set at size 0 shows nothing, so it is neither a box nor content.
function readText(textNode, node) {
  const box = shownBox(textNode);
  node.box = union(node.box, box);
  node.content ||= box !== null;
}

function readChildren(el, node) {
  if (el.tagName === "IMG") node.box = shownBox(el);
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE && child.data.trim()) {
      readText(child, node);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const kid = buildNode(child);
      if (!kid) continue;
      node.kids.push(kid);
      node.box = union(node.box, kid.box);
      node.solid ||= kid.solid;
      node.content ||= kid.content || kid.solid;
    }
  }
}

// shortcut: exempt anyway: auto margins or a centring parent with no free space, a wrapper's own
// padding beside a centred child. Reported anyway: bare text in a centring box, display: contents.
function isCenteredBlock(el, cs, node) {
  const auto = ["left", "right"].map(
    (side) => el.computedStyleMap().get(`margin-${side}`).value === "auto"
  );
  if (auto.some(Boolean)) return auto.every(Boolean);
  const from = node.kids.filter((kid) => kid.box && kid.box.l === node.box.l);
  if (from.length > 0 && from.every((kid) => kid.cssCentered)) return true;
  const outer = getComputedStyle(el.parentElement);
  const own = (self, items) => (self === "auto" ? items : self);
  const column = outer.flexDirection.startsWith("column");
  const places = {
    flex: [column ? own(cs.alignSelf, outer.alignItems) : outer.justifyContent],
    grid: [own(cs.justifySelf, outer.justifyItems), outer.justifyContent]
  };
  const values = places[outer.display.replace("inline-", "")] ?? [];
  return values.some((value) => value.endsWith("center"));
}

function svgNode(el, cs, node) {
  // An svg icon is a picture: it holds a box like an img, and is not text.
  node.box = shownBox(el);
  node.cssCentered = isCenteredBlock(el, cs, node);
  node.centredContent = false;
  return node;
}

function fillNode(el, cs, node, rect, sized) {
  if (el.matches(PAGE.control)) {
    Object.assign(node, { box: bounds(rect), solid: true });
    return;
  }
  readChildren(el, node);
  // A table cell's left edge is its column's edge: the box is the cell's own, not
  // the union of its text, which a right-aligned number would drag out of the column.
  if (cs.display === "table-cell") {
    node.cell = true;
    if (node.content && sized) node.box = bounds(rect);
  }
  const pads = PAGE.padding
    .map((name) => parseFloat(cs[name]))
    .filter((v) => v > 0);
  if (node.content && sized && !node.inline && pads.length && isDecorated(cs)) {
    Object.assign(node, {
      box: bounds(rect),
      solid: true,
      cardPad: Math.min(...pads)
    });
  }
}

function buildNode(el) {
  const cs = getComputedStyle(el);
  if (isHidden(el, cs)) return null;
  const rect = el.getBoundingClientRect();
  const sized = rect.width > 0 && rect.height > 0;
  const node = {
    sel: selectorOf(el),
    inline: cs.display === "inline",
    centered: cs.textAlign === "center",
    sp: sized && !(el instanceof SVGElement) ? spacingOf(el, cs) : {},
    kids: [],
    box: null,
    solid: false,
    cardPad: null,
    cssCentered: false,
    centredContent: false,
    cell: false
  };
  if (el instanceof SVGElement) return svgNode(el, cs, node);
  fillNode(el, cs, node, rect, sized);
  node.cssCentered = isCenteredBlock(el, cs, node);
  // Content that is centred at every level is no edge to line up with, however deeply
  // the centring is wrapped: "centred text is not compared" all the way down.
  node.centredContent = node.kids.length
    ? node.kids.every((kid) => kid.centredContent)
    : node.centered;
  return node;
}

function collectTree() {
  const kids = [...document.body.children].map(buildNode).filter(Boolean);
  return { sel: "body", kids, sp: {}, box: null };
}

// shortcut: the page functions are joined as source text, so each must stay a plain
// function declaration; move to an injected script file when they grow past one module.
export const PAGE_SOURCE = `(() => {
  const PAGE = ${JSON.stringify(PAGE)};
  ${[bounds, union, segment, selectorOf, spacingOf, isDecorated, shownBox, isHidden, isCenteredBlock, readText, readChildren, svgNode, fillNode, buildNode, collectTree].map(String).join("\n")}
  return collectTree();
})()`;
