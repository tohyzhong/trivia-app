// DOM spacing and alignment audit (1920x1080 reference, 390x844 checked as well).
// auditPage(page, screen) measures the visible page and returns findings
// { screen, rule, selector, detail }; compareWithBaseline and pruneBaseline
// keep a shrink-only baseline of finding counts per screen and rule.
//
// Terms (the findings are reproducible because every term is measured, not guessed):
//   text item   an element whose subtree holds visible text. Its box is the union of its
//               text-node boxes. display:inline elements are part of running text and are
//               never items; flex, grid, block and inline-block children are.
//   control     button, input, select, textarea or [role=button]; its box is its border box.
//   card        a non-inline element with a visible border, background or shadow, at least
//               one non-zero padding side and visible content; its box is its border box.
//   row         items of one parent whose vertical ranges overlap by at least half of the
//               smaller height. Inside a row, text-gap compares neighbours left to right.
//   list        the rows of one parent (a ul, ol, grid, flex column or plain block). The
//               left edge of a row is its leftmost item; centred text is not compared.
//
// An element nobody can see (display none, visibility hidden or opacity 0, or inside one that is)
// is not measured: it cannot be misaligned.
//
// Rules of the spacing and alignment audit; every measured value is rounded to whole px, off-scale to 0.01 px:
//   text-gap      gap under 16 between two text items in a row (a control or card is not
//                 text); detail = the gap, selector = the right-hand item.
//   column-start  row left edge that differs from the most common one among rows CSS does
//                 not centre (all rows if it centres all; ties: the topmost); detail = the
//                 offset. Over 3 px not reported if CSS centres its leftmost item: both side
//                 margins auto, a flex or grid parent centring it, or every child at its edge.
//   near-edge     the column-start cases whose offset is 1-3 px, which read as accident.
//   off-scale     margin, padding or row/column gap not in 4/8/12/16/24/32/48/64 (0 and
//                 auto are ignored); selector ends in [css-property], detail = the value.
//   card-padding  smallest non-zero padding side of a card under 24; detail = that side.
//
// selector: tag.firstClass[:nth-of-type(n)] segments from the nearest [data-testid] or #id
// (otherwise from body), so a finding keeps its identity while the page re-renders.
// shortcut: centre-axis alignment and right-aligned numbers are not measured.

const SCALE = new Set([4, 8, 12, 16, 24, 32, 48, 64]);
const MIN_TEXT_GAP = 16;
const MIN_CARD_PADDING = 24;
const NEAR_EDGE_MAX = 3;
const MIN_ROW_OVERLAP = 0.5;

// Browser side. These functions are serialised into the page (see collectTree), so they
// reference only each other, the PAGE constants and browser globals.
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

function textBox(textNode) {
  const range = document.createRange();
  range.selectNodeContents(textNode);
  const rect = range.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? bounds(rect) : null;
}

function isHidden(el, cs) {
  return (
    PAGE.skip.includes(el.tagName) ||
    el instanceof SVGElement ||
    cs.display === "none" ||
    cs.visibility === "hidden" ||
    cs.opacity === "0"
  );
}

function readChildren(el, node) {
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE && child.data.trim()) {
      node.box = union(node.box, textBox(child));
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const kid = buildNode(child);
      if (!kid) continue;
      node.kids.push(kid);
      node.box = union(node.box, kid.box);
      node.solid ||= kid.solid;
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

function buildNode(el) {
  const cs = getComputedStyle(el);
  if (isHidden(el, cs)) return null;
  const rect = el.getBoundingClientRect();
  const sized = rect.width > 0 && rect.height > 0;
  const node = {
    sel: selectorOf(el),
    inline: cs.display === "inline",
    centered: cs.textAlign === "center",
    sp: sized ? spacingOf(el, cs) : {},
    kids: [],
    box: null,
    solid: false,
    cardPad: null,
    cssCentered: false
  };
  if (el.matches(PAGE.control)) {
    Object.assign(node, { box: bounds(rect), solid: true });
  } else {
    readChildren(el, node);
    const pads = PAGE.padding
      .map((name) => parseFloat(cs[name]))
      .filter((v) => v > 0);
    if (node.box && sized && !node.inline && pads.length && isDecorated(cs)) {
      Object.assign(node, {
        box: bounds(rect),
        solid: true,
        cardPad: Math.min(...pads)
      });
    }
  }
  node.cssCentered = isCenteredBlock(el, cs, node);
  return node;
}

function collectTree() {
  const kids = [...document.body.children].map(buildNode).filter(Boolean);
  return { sel: "body", kids, sp: {}, box: null };
}

// shortcut: the page functions are joined as source text, so each must stay a plain
// function declaration; move to an injected script file when they grow past one module.
const PAGE_SOURCE = `(() => {
  const PAGE = ${JSON.stringify(PAGE)};
  ${[bounds, union, segment, selectorOf, spacingOf, isDecorated, textBox, isHidden, isCenteredBlock, readChildren, buildNode, collectTree].map(String).join("\n")}
  return collectTree();
})()`;

const round = (value, places = 0) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

function* walk(node) {
  yield node;
  for (const kid of node.kids) yield* walk(kid);
}

function spacingFindings(node) {
  const found = [];
  for (const [name, value] of Object.entries(node.sp)) {
    const px = round(value, 2);
    if (!SCALE.has(px)) {
      found.push({
        rule: "off-scale",
        selector: `${node.sel}[${name}]`,
        detail: px
      });
    }
  }
  if (node.cardPad !== null && round(node.cardPad) < MIN_CARD_PADDING) {
    found.push({
      rule: "card-padding",
      selector: node.sel,
      detail: round(node.cardPad)
    });
  }
  return found;
}

const verticalOverlap = (a, b) => Math.min(a.b, b.b) - Math.max(a.t, b.t);

function groupRows(items) {
  const rows = [];
  const ordered = [...items].sort(
    (a, b) => a.box.t - b.box.t || a.box.l - b.box.l
  );
  for (const item of ordered) {
    const row = rows.at(-1);
    const smaller =
      row && Math.min(row.band.b - row.band.t, item.box.b - item.box.t);
    if (
      row &&
      verticalOverlap(row.band, item.box) >= smaller * MIN_ROW_OVERLAP
    ) {
      row.items.push(item);
      row.band = {
        ...row.band,
        t: Math.min(row.band.t, item.box.t),
        b: Math.max(row.band.b, item.box.b)
      };
    } else {
      rows.push({ band: { ...item.box }, items: [item] });
    }
  }
  return rows;
}

function textGapFindings(row) {
  const items = [...row.items].sort((a, b) => a.box.l - b.box.l);
  const found = [];
  for (let i = 1; i < items.length; i++) {
    const [left, right] = [items[i - 1], items[i]];
    const gap = round(right.box.l - left.box.r);
    if (!left.solid && !right.solid && gap < MIN_TEXT_GAP) {
      found.push({ rule: "text-gap", selector: right.sel, detail: gap });
    }
  }
  return found;
}

// Most common value; the first one seen wins a tie.
function mostCommon(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].reduce((best, entry) =>
    entry[1] > best[1] ? entry : best
  )[0];
}

function columnFindings(rows) {
  const leaders = rows
    .map((row) => row.items.reduce((a, b) => (b.box.l < a.box.l ? b : a)))
    .filter((item) => !item.centered);
  if (leaders.length < 2) return [];
  const flush = leaders.filter((item) => !item.cssCentered);
  const voters = flush.length ? flush : leaders;
  const edge = mostCommon(voters.map((item) => round(item.box.l)));
  return leaders.flatMap((item) => {
    const offset = Math.abs(round(item.box.l) - edge);
    const base = { selector: item.sel, detail: offset };
    if (offset === 0 || (item.cssCentered && offset > NEAR_EDGE_MAX)) return [];
    const found = [{ rule: "column-start", ...base }];
    if (offset <= NEAR_EDGE_MAX) found.push({ rule: "near-edge", ...base });
    return found;
  });
}

function layoutFindings(node) {
  const items = node.kids.filter((kid) => kid.box && !kid.inline);
  const rows = groupRows(items);
  return [...rows.flatMap(textGapFindings), ...columnFindings(rows)];
}

function analyseTree(tree) {
  const found = [];
  for (const node of walk(tree)) {
    found.push(...spacingFindings(node), ...layoutFindings(node));
  }
  return found;
}

export async function auditPage(page, screen) {
  const tree = await page.evaluate(PAGE_SOURCE);
  return analyseTree(tree).map((finding) => ({ screen, ...finding }));
}

// The baseline's spacing counts are { "<project>:<screen>": { "<rule>": <count> } }. A count
// names no element, so two things are not caught: a listed element that gets worse, and a new
// problem on the same screen and rule as one fixed in the same change. A screen name is audited
// by one test: a test is checked against the whole count of its screens.
//
// One finding per element, screen and rule, however often the screen is audited.
const distinct = (findings) => [
  ...new Map(
    findings.map((f) => [JSON.stringify([f.screen, f.rule, f.selector]), f])
  ).values()
];

function countFindings(findings) {
  const counts = {};
  for (const { screen, rule } of distinct(findings)) {
    counts[screen] ??= {};
    counts[screen][rule] = (counts[screen][rule] ?? 0) + 1;
  }
  return counts;
}

// Every screen and rule whose count in head is above its count in base (missing means 0).
export function grownCounts(head, base) {
  return Object.entries(head).flatMap(([screen, rules]) =>
    Object.entries(rules).flatMap(([rule, count]) => {
      const known = base[screen]?.[rule] ?? 0;
      return count > known ? [{ screen, rule, base: known, head: count }] : [];
    })
  );
}

// The pairs that grew past the baseline, each with all of its findings: a count cannot tell
// which of them is the new one.
export function compareWithBaseline(findings, baselineCounts) {
  const found = distinct(findings);
  return grownCounts(countFindings(found), baselineCounts).map((pair) => ({
    ...pair,
    findings: found.filter(
      (f) => f.screen === pair.screen && f.rule === pair.rule
    )
  }));
}

// The baseline only tightens: a count of an audited screen drops to the current one, a pair that
// no longer occurs is removed, and no pair is added or raised.
export function pruneBaseline(baselineCounts, currentFindings, screens) {
  const current = countFindings(currentFindings);
  const audited = new Set(screens);
  return Object.fromEntries(
    Object.entries(baselineCounts).flatMap(([screen, rules]) => {
      if (!audited.has(screen)) return [[screen, rules]];
      const kept = Object.entries(rules).flatMap(([rule, count]) => {
        const now = Math.min(count, current[screen]?.[rule] ?? 0);
        return now ? [[rule, now]] : [];
      });
      return kept.length ? [[screen, Object.fromEntries(kept)]] : [];
    })
  );
}
