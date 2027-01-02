// Runs inside the page (tools/check_colours.cjs passes it to Playwright).
// Returns every visible piece of text with the colour of its letters and of
// what is behind them, as the browser renders them, and every colour the
// page paints with the box it paints, or says what it couldn't read.
//
// Rendered means: what is painted under the text at a point (from
// elementsFromPoint), composited bottom up over the white of the canvas,
// with opacity applied as browsers apply it (each element with opacity
// below 1 is a group, composited on its own and then blended), and with
// the saturate filters of each element's ancestors applied to its colours.
(scope) => {
  "use strict";
  const out = { texts: [], paints: [], unread: [] };
  const num = (s) => parseFloat(s);
  const hit = document.createElement("style");
  // elementsFromPoint skips elements a click passes through; while measuring,
  // every element takes clicks, so every painted layer is found.
  hit.textContent = "*,::before,::after{pointer-events:auto !important}";
  document.head.appendChild(hit);
  const MEDIA = new Set(["CANVAS", "IMG", "VIDEO", "IFRAME", "OBJECT", "EMBED", "PICTURE"]);
  // An HTML media element, or an SVG image (whose tag name is "image").
  const isMedia = (e) => MEDIA.has(e.tagName) || e instanceof SVGImageElement;
  const masked = (cs) => [cs.maskImage, cs.webkitMaskImage].some((v) => v && v !== "none");
  const OTHER_FUNCTIONS = /\b(?:oklch|oklab|lab|lch|hsla?|hwb|color-mix|light-dark|device-cmyk)\(|\bcolor\((?!srgb\s)/;

  function parse(c) {
    if (!c) return null;
    c = c.trim();
    const c0 = c;
    let m = c.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(num);
      const c = [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1];
      return c.some((x) => !Number.isFinite(x)) ? { unparsed: c0 } : c;
    }
    m = c.match(/^color\(srgb\s+([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s\/]+/).filter(Boolean).map(num);
      const c = [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
      return c.some((x) => !Number.isFinite(x)) ? { unparsed: c0 } : c;
    }
    if (c === "transparent") return [0, 0, 0, 0];
    return { unparsed: c };
  }
  // saturate(s), as the Filter Effects specification defines it, in sRGB
  // (Chromium applies CSS filter functions in sRGB).
  function saturate(c, s) {
    const [r, g, b, a] = c;
    const m = [
      0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
      0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
      0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
    const cl = (x) => Math.min(1, Math.max(0, x));
    return [cl(m[0] * r + m[1] * g + m[2] * b), cl(m[3] * r + m[4] * g + m[5] * b),
            cl(m[6] * r + m[7] * g + m[8] * b), a];
  }
  function filtersOf(cs) {
    const f = cs.filter;
    if (!f || f === "none") return [];
    const list = [];
    const re = /([a-z-]+)\(([^)]*)\)/g;
    let m;
    while ((m = re.exec(f))) list.push([m[1], m[2]]);
    if (!list.length) list.push(["unknown", f]);
    return list;
  }
  function applyFilters(c, fl) {
    for (const [fname, arg] of fl) {
      if (fname !== "saturate") return null; // a filter this check doesn't model
      c = saturate(c, num(arg) * (arg.trim().endsWith("%") ? 0.01 : 1));
    }
    return c;
  }
  // Colours as found in a gradient; null when it holds a colour this check
  // doesn't read.
  function stopsOf(img) {
    if (OTHER_FUNCTIONS.test(img)) return null;
    const cs = [];
    const re = /(rgba?\([^)]*\)|color\(srgb[^)]*\))/g;
    let m;
    while ((m = re.exec(img))) cs.push(parse(m[1]));
    return cs.length && cs.every((x) => x && !x.unparsed) ? cs : null;
  }
  function chain(el) {
    const list = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) list.unshift(e);
    return list;
  }
  function name(el) {
    let s = el.tagName.toLowerCase();
    if (el.id) return s + "#" + el.id;
    if (el.classList.length) s += "." + [...el.classList].join(".");
    const p = el.parentElement;
    if (!p) return s;
    const ps = p.id ? p.tagName.toLowerCase() + "#" + p.id
      : p.tagName.toLowerCase() + (p.classList.length ? "." + [...p.classList].join(".") : "");
    return ps + " > " + s;
  }
  function filtersFor(el) {
    let filters = [];
    for (const a of chain(el)) filters = filters.concat(filtersOf(getComputedStyle(a)));
    return filters;
  }
  // The opacity groups el paints in, outermost first.
  function groupsFor(el) {
    return chain(el).filter((a) => num(getComputedStyle(a).opacity) < 1)
      .map((a) => ({ el: a, op: num(getComputedStyle(a).opacity) }));
  }
  function opacityFor(el) { return groupsFor(el).reduce((x, g) => x * g.op, 1); }
  function filtered(el, colour) { return applyFilters(colour, filtersFor(el)); }
  // A paint's colour as shown, its opacity folded in (for the palette rules).
  function shown(el, colour) {
    const c = filtered(el, colour);
    return c ? [c[0], c[1], c[2], c[3] * opacityFor(el)] : null;
  }
  // What one element paints behind text: its background colour, then its
  // gradient (any one of whose stops may be under the text). Each slot is a
  // list of alternatives.
  function slotsOf(e) {
    const cs = getComputedStyle(e);
    const slots = [];
    const bc = parse(cs.backgroundColor);
    if (bc && bc.unparsed) return { unknown: "background colour " + bc.unparsed + " on " + name(e) };
    if (bc && bc[3] > 0) {
      const c = filtered(e, bc);
      if (!c) return { unknown: "filter " + cs.filter + " on " + name(e) };
      slots.push([c]);
    }
    const img = cs.backgroundImage;
    if (img && img !== "none") {
      if (/url\(/.test(img)) return { unknown: "a background image on " + name(e) };
      const stops = stopsOf(img);
      if (!stops) return { unknown: "a gradient this check doesn't read on " + name(e) + ": " + img.slice(0, 60) };
      const alts = [];
      for (const x of stops) {
        const c = filtered(e, x);
        if (!c) return { unknown: "filter " + cs.filter + " on " + name(e) };
        alts.push(c);
      }
      slots.push(alts);
    }
    return { slots };
  }
  // A pseudo-element that paints (a background) at the point, if any.
  function pseudoAt(e, x, y) {
    for (const pseudo of ["::before", "::after"]) {
      const ps = getComputedStyle(e, pseudo);
      if (!ps.content || ps.content === "none" || ps.content === "normal") continue;
      if (num(ps.opacity) === 0 || ps.display === "none") continue;
      const bc = parse(ps.backgroundColor);
      const fills = (bc && (bc.unparsed || bc[3] > 0)) || (ps.backgroundImage && ps.backgroundImage !== "none");
      const ring = borderWidths(ps);
      if (!fills && !ring) continue;
      if (!["absolute", "fixed"].includes(ps.position)) return name(e) + pseudo + " (its box can't be read)";
      const cs = getComputedStyle(e);
      if (ps.position === "absolute" && cs.position === "static") return name(e) + pseudo + " (its box can't be read)";
      // A margin or a transform moves the box away from its insets.
      if (["marginLeft", "marginRight", "marginTop", "marginBottom"].some((k) => num(ps[k]) !== 0) ||
          (ps.transform && ps.transform !== "none") || (ps.translate && ps.translate !== "none") ||
          (ps.rotate && ps.rotate !== "none") || (ps.scale && ps.scale !== "none"))
        return name(e) + pseudo + " (its box can't be read: a margin or a transform)";
      const r = e.getBoundingClientRect();
      const box = ps.position === "fixed" ? { l: 0, t: 0, r: innerWidth, b: innerHeight }
        : { l: r.left + num(cs.borderLeftWidth), t: r.top + num(cs.borderTopWidth), r: r.right - num(cs.borderRightWidth), b: r.bottom - num(cs.borderBottomWidth) };
      const px = (v) => (/^-?[\d.]+px$/.test(v) ? num(v) : null);
      const L = px(ps.left), R = px(ps.right), T = px(ps.top), B = px(ps.bottom), W = px(ps.width), H = px(ps.height);
      const x1 = L !== null ? box.l + L : R !== null && W !== null ? box.r - R - W : null;
      const x2 = R !== null ? box.r - R : x1 !== null && W !== null ? x1 + W : null;
      const y1 = T !== null ? box.t + T : B !== null && H !== null ? box.b - B - H : null;
      const y2 = B !== null ? box.b - B : y1 !== null && H !== null ? y1 + H : null;
      if ([x1, x2, y1, y2].includes(null)) return name(e) + pseudo + " (its box can't be read)";
      // Chromium gives all four insets of an absolutely placed
      // pseudo-element in pixels, so the outer box comes from them (the
      // width and height are only a fallback). The point is checked against
      // that box, and borders only in their ring.
      if (!(x >= x1 && x <= x2 && y >= y1 && y <= y2)) continue;
      if (fills) return name(e) + pseudo;
      if (!(x >= x1 + ring.l && x <= x2 - ring.r && y >= y1 + ring.t && y <= y2 - ring.b)) return name(e) + pseudo + " (its border)";
    }
    return null;
  }
  // The widths of a box's visible borders, or null when it has none.
  function borderWidths(cs) {
    const w = {};
    let any = false;
    for (const [k, side] of [["t", "Top"], ["r", "Right"], ["b", "Bottom"], ["l", "Left"]]) {
      const width = num(cs["border" + side + "Width"]) || 0, col = parse(cs["border" + side + "Color"]);
      const shows = width > 0 && cs["border" + side + "Style"] !== "none" && col && (col.unparsed || col[3] > 0);
      w[k] = shows ? width : 0;
      if (shows) any = true;
    }
    return any ? w : null;
  }
  // Whether e paints at the point: its background, an image or a shape
  // over its whole box, a border only in its ring.
  function paintsAt(e, x, y) {
    const cs = getComputedStyle(e);
    const bc = parse(cs.backgroundColor);
    if (bc && (bc.unparsed || bc[3] > 0)) return true;
    if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
    if (isMedia(e)) return true;
    if (e instanceof SVGGraphicsElement && !(e instanceof SVGSVGElement) && !(e instanceof SVGGElement))
      return (cs.fill && cs.fill !== "none") || (cs.stroke && cs.stroke !== "none");
    const ring = borderWidths(cs);
    if (!ring) return false;
    const r = e.getBoundingClientRect();
    return !(x >= r.left + ring.l && x <= r.right - ring.r && y >= r.top + ring.t && y <= r.bottom - ring.b);
  }
  function paintsAnything(e) {
    const cs = getComputedStyle(e);
    const bc = parse(cs.backgroundColor);
    if (bc && (bc.unparsed || bc[3] > 0)) return true;
    if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
    if (isMedia(e)) return true;
    if (e instanceof SVGGraphicsElement && !(e instanceof SVGSVGElement) && !(e instanceof SVGGElement))
      return (cs.fill && cs.fill !== "none") || (cs.stroke && cs.stroke !== "none");
    return false;
  }
  // Source-over in premultiplied RGBA, with opacity groups.
  function composite(layers) {
    const stack = [{ el: null, op: 1, px: [1, 1, 1, 1] }];
    const flush = (depth) => {
      while (stack.length - 1 > depth) {
        const g = stack.pop(), below = stack[stack.length - 1];
        const a = g.px[3] * g.op;
        below.px = [0, 1, 2].map((i) => g.px[i] * g.op + below.px[i] * (1 - a)).concat(a + below.px[3] * (1 - a));
      }
    };
    for (const L of layers) {
      let k = 0;
      while (k < L.groups.length && k + 1 < stack.length && stack[k + 1].el === L.groups[k].el) k++;
      flush(k);
      for (const g of L.groups.slice(k)) stack.push({ el: g.el, op: g.op, px: [0, 0, 0, 0] });
      const top = stack[stack.length - 1], a = L.c[3];
      top.px = [0, 1, 2].map((i) => L.c[i] * a + top.px[i] * (1 - a)).concat(a + top.px[3] * (1 - a));
    }
    flush(0);
    return stack[0].px;
  }
  // At one point of el's text: pairs of [the letters' pixel, the pixel
  // behind them], one pair for each choice of gradient stops.
  function pairsAt(el, fg, x, y) {
    const all = document.elementsFromPoint(x, y).filter((e) => !e.closest(".grain"));
    const i = all.indexOf(el);
    if (i < 0) return { unknown: "something covers the text, or it is clipped" };
    for (const e of all.slice(0, i)) {
      if (el.contains(e) && getComputedStyle(e).position === "static") continue;
      if (paintsAt(e, x, y) || pseudoAt(e, x, y)) return { unknown: "something is painted over the text: " + name(e) };
    }
    // Down from the text to the first layer that hides what is under it (an
    // opaque background, in no opacity group and blending normally);
    // nothing beneath that is seen.
    let cut = all.length;
    for (let j = i; j < all.length; j++) {
      const e = all[j], cs = getComputedStyle(e), bc = parse(cs.backgroundColor);
      if (bc && !bc.unparsed && bc[3] === 1 && opacityFor(e) === 1 && (!cs.mixBlendMode || cs.mixBlendMode === "normal")) { cut = j + 1; break; }
    }
    const below = all.slice(i, cut).reverse(); // bottom first, el last
    const slots = [];
    for (const e of below) {
      const cs = getComputedStyle(e);
      if (cs.mixBlendMode && cs.mixBlendMode !== "normal") return { unknown: "a blend mode on " + name(e) };
      if (cs.backdropFilter && cs.backdropFilter !== "none") return { unknown: "a backdrop filter on " + name(e) };
      if (e !== el && isMedia(e)) return { unknown: "the text is over a " + e.tagName.toLowerCase() };
      if (masked(cs)) return { unknown: "a mask on " + name(e) };
      if (e !== el && e instanceof SVGGraphicsElement && !(e instanceof SVGSVGElement) && !(e instanceof SVGGElement) && paintsAnything(e))
        return { unknown: "the text is over an SVG shape (" + name(e) + ")" };
      const p = pseudoAt(e, x, y);
      if (p) return { unknown: "a pseudo-element paints at the text: " + p };
      const s = slotsOf(e);
      if (s.unknown) return { unknown: s.unknown };
      const groups = groupsFor(e);
      for (const alts of s.slots) slots.push({ alts, groups });
    }
    for (const e of chain(el)) {
      const cs = getComputedStyle(e);
      if (cs.mixBlendMode && cs.mixBlendMode !== "normal") return { unknown: "a blend mode on " + name(e) };
      if (masked(cs)) return { unknown: "a mask on " + name(e) };
    }
    let combos = [[]];
    for (const s of slots) {
      const next = [];
      for (const c of combos) for (const a of s.alts) next.push(c.concat([{ c: a, groups: s.groups }]));
      combos = next;
      if (combos.length > 256) return { unknown: "too many gradient stops under the text" };
    }
    const text = { c: fg, groups: groupsFor(el) };
    return { pairs: combos.map((layers) => [composite(layers.concat([text])), composite(layers)]) };
  }
  // Not drawn at all: hidden, fully transparent, or clipped away. Text
  // that is hidden or transparent may be shown later (by a script, as it
  // scrolls into view), so it is reported as unread (undrawn below);
  // clipped away is the pattern for text meant only for screen readers.
  function invisible(el) { return clipped(el) || undrawn(el); }
  function clipped(el) {
    for (const e of chain(el)) {
      const c = getComputedStyle(e);
      if (c.clipPath && /inset\(50%/.test(c.clipPath)) return true;
      if (c.clip && /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(c.clip)) return true;
    }
    return false;
  }
  function undrawn(el) {
    if (getComputedStyle(el).visibility !== "visible") return true;
    return chain(el).some((e) => num(getComputedStyle(e).opacity) === 0);
  }
  function textBox(el) {
    const range = document.createRange();
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) {
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) return r;
    }
    return el.getBoundingClientRect();
  }
  // How much the element is scaled on screen: an SVG's viewBox and
  // transforms, or CSS transforms on it and its ancestors.
  function scaleOf(el) {
    if (el instanceof SVGGraphicsElement) {
      const m = el.getScreenCTM();
      return m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1;
    }
    let s = 1;
    for (const a of chain(el)) {
      const cs = getComputedStyle(a);
      const t = cs.transform;
      if (t && t !== "none") { const m = new DOMMatrixReadOnly(t); s *= Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)); }
      if (cs.scale && cs.scale !== "none") {
        const v = cs.scale.split(/\s+/).map((x) => (x.endsWith("%") ? num(x) / 100 : num(x)));
        s *= Math.sqrt(Math.abs(v[0] * (v.length > 1 ? v[1] : v[0])));
      }
      if (cs.zoom && num(cs.zoom) > 0 && num(cs.zoom) !== 1) s *= num(cs.zoom);
    }
    return s;
  }
  // The colour the letters are filled with, before filters.
  function letters(el, cs) {
    if (el instanceof SVGElement) {
      const c = parse(cs.fill);
      if (!c || c.unparsed) return c;
      return [c[0], c[1], c[2], c[3] * num(cs.fillOpacity || "1")];
    }
    const fill = parse(cs.webkitTextFillColor);
    return fill && !fill.unparsed ? fill : parse(cs.color);
  }
  const pageBox = (r) => ({ left: r.left + scrollX, top: r.top + scrollY, right: r.right + scrollX, bottom: r.bottom + scrollY });
  const stuck = (el) => chain(el).some((a) => ["sticky", "fixed"].includes(getComputedStyle(a).position));

  // Elements that are laid out (an element inside display: none has no
  // boxes) and drawn; display: contents ones are kept for the text pass.
  const elements = [...document.querySelectorAll("body *")].filter((el) =>
    !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName) &&
    (getComputedStyle(el).display === "contents" || el.getClientRects().length > 0) &&
    !invisible(el) && !el.closest(".grain"));
  const smil = document.querySelector("animate, animateColor, animateMotion, animateTransform, set");
  if (smil) out.unread.push({ where: name(smil), why: "an SVG animation element, which can't be settled" });
  const reused = document.querySelector("use, marker");
  if (reused) out.unread.push({ where: name(reused), why: "SVG drawn through use or marker, which this check doesn't read" });
  // Text that is laid out but not drawn now: a script may show it later.
  for (const el of document.querySelectorAll("body *")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName) || el.closest(".grain")) continue;
    if (scope && !el.closest(scope)) continue;
    if (el.getClientRects().length === 0 || clipped(el) || !undrawn(el)) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").replace(/\s+/g, " ").trim();
    if (own) out.unread.push({ where: name(el), text: own.slice(0, 60), why: "text that isn't drawn now (at opacity 0 or hidden), which a script may show" });
  }

  // 1. Every colour painted, with its box in page coordinates (at the top of
  //    the page; a box that stays on screen as the page scrolls is marked,
  //    since anything can pass beneath it).
  scrollTo({ left: 0, top: 0, behavior: "instant" });
  for (const el of elements) {
    const cs = getComputedStyle(el);
    if (cs.display === "contents") continue; // it paints nothing itself
    let box = pageBox(el.getBoundingClientRect());
    if (el instanceof SVGGraphicsElement && !(el instanceof SVGSVGElement) && cs.stroke && cs.stroke !== "none") {
      // A shape's box leaves out its stroke: a straight line's is zero
      // across. Widen it by half the stroke, as drawn on screen.
      const w = num(cs.strokeWidth) * scaleOf(el) / 2;
      box = { left: box.left - w, top: box.top - w, right: box.right + w, bottom: box.bottom + w };
    }
    const isStuck = stuck(el);
    const add = (role, c, b) => out.paints.push({ role, where: name(el), c, box: b || box, stuck: isStuck });
    const paint = (role, raw, b, extraAlpha = 1) => {
      const p = parse(raw);
      if (!p) return;
      if (p.unparsed) { out.unread.push({ where: name(el), why: role + " colour " + p.unparsed }); return; }
      if (p[3] === 0) return;
      const r = shown(el, [p[0], p[1], p[2], p[3] * extraAlpha]);
      if (!r) { out.unread.push({ where: name(el), why: role + " under filter " + cs.filter }); return; }
      add(role, r, b);
    };
    const gradient = (role, img, b) => {
      if (/url\(/.test(img)) { out.unread.push({ where: name(el), why: "a background image" }); return; }
      const stops = stopsOf(img);
      if (!stops) { out.unread.push({ where: name(el), why: "a gradient this check doesn't read: " + img.slice(0, 60) }); return; }
      for (const s of stops) if (s[3] > 0) { const r = shown(el, s); if (r) add(role, r, b); }
    };
    if (cs.mixBlendMode && cs.mixBlendMode !== "normal") out.unread.push({ where: name(el), why: "a blend mode" });
    if (cs.backdropFilter && cs.backdropFilter !== "none") out.unread.push({ where: name(el), why: "a backdrop filter" });
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) {
      const l = letters(el, cs);
      if (l && !l.unparsed && l[3] > 0) { const r = shown(el, l); if (r) add("text", r, pageBox(textBox(el))); }
    }
    paint("background", cs.backgroundColor);
    if (cs.backgroundImage && cs.backgroundImage !== "none") gradient("background", cs.backgroundImage);
    for (const side of ["Top", "Right", "Bottom", "Left"])
      if (num(cs["border" + side + "Width"]) > 0 && cs["border" + side + "Style"] !== "none")
        paint("border", cs["border" + side + "Color"]);
    if (el instanceof SVGGraphicsElement && !(el instanceof SVGSVGElement)) {
      for (const [prop, op] of [["fill", "fillOpacity"], ["stroke", "strokeOpacity"]]) {
        const v = cs[prop];
        if (!v || v === "none") continue;
        if (/url\(/.test(v)) { out.unread.push({ where: name(el), why: "an SVG " + prop + " from a paint server" }); continue; }
        paint("svg " + prop, v, undefined, num(cs[op] || "1"));
      }
    }
    for (const pseudo of ["::before", "::after"]) {
      const ps = getComputedStyle(el, pseudo);
      if (!ps.content || ps.content === "none" || ps.content === "normal") continue;
      if (ps.content !== '""') out.unread.push({ where: name(el) + pseudo, why: "text in a pseudo-element: " + ps.content.slice(0, 40) });
      if (num(ps.opacity) === 0) continue;
      // A pseudo-element's own filter applies to its paint on top of its host's; this check models only the host's.
      if (ps.filter && ps.filter !== "none") { out.unread.push({ where: name(el) + pseudo, why: "a pseudo-element under its own filter " + ps.filter }); continue; }
      const p = parse(ps.backgroundColor);
      if (p && p.unparsed) out.unread.push({ where: name(el) + pseudo, why: "background colour " + p.unparsed });
      else if (p && p[3] > 0) { const r = shown(el, [p[0], p[1], p[2], p[3] * num(ps.opacity)]); if (r) add("background", r); }
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        if (!(num(ps["border" + side + "Width"]) > 0) || ps["border" + side + "Style"] === "none") continue;
        const bp = parse(ps["border" + side + "Color"]);
        if (bp && bp.unparsed) out.unread.push({ where: name(el) + pseudo, why: "border colour " + bp.unparsed });
        else if (bp && bp[3] > 0) { const r = shown(el, [bp[0], bp[1], bp[2], bp[3] * num(ps.opacity)]); if (r) add("border", r); }
      }
      if (ps.backgroundImage && ps.backgroundImage !== "none") {
        const stops = stopsOf(ps.backgroundImage);
        if (!stops || /url\(/.test(ps.backgroundImage)) out.unread.push({ where: name(el) + pseudo, why: "a pseudo-element's background image or gradient" });
        else for (const s of stops) { const r = shown(el, [s[0], s[1], s[2], s[3] * num(ps.opacity)]); if (r && s[3] > 0) add("background", r); }
      }
    }
    if (isMedia(el) && el.tagName !== "CANVAS")
      out.unread.push({ where: name(el), why: "pixels of an " + el.tagName.toLowerCase() });
    if (el.tagName === "CANVAS") {
      try {
        const d = el.getContext("2d").getImageData(0, 0, el.width, el.height).data;
        const seen = new Map();
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 250) {
          const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
          seen.set(k, (seen.get(k) || 0) + 1);
        }
        for (const [k, n] of seen) if (n >= 4) {
          const r = shown(el, [(k >> 16) / 255, ((k >> 8) & 255) / 255, (k & 255) / 255, 1]);
          if (r) add("canvas", r);
        }
      } catch (e) { out.unread.push({ where: name(el), why: "canvas pixels: " + e.message }); }
    }
  }
  // Style rules for other pseudo-elements (a range input's track and thumb,
  // scrollbars, ::marker, ::first-line and the rest): their colours are
  // painted at the elements they belong to, or, where they style text, are
  // something this check doesn't read.
  const TEXT_PSEUDO = /::(first-line|first-letter|marker|placeholder)\b/;
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  document.body.appendChild(probe);
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.cssRules && rule.media && !matchMedia(rule.media.mediaText).matches) continue;
      if (rule.cssRules && !rule.selectorText) { walk(rule.cssRules); continue; }
      if (!rule.selectorText || !rule.style) continue;
      for (const sel of rule.selectorText.split(",")) {
        const m = sel.match(/::?([a-z-]+)(?:\([^)]*\))?\s*$/i);
        const pseudo = m && sel.includes("::") ? m[1] : null;
        if (!pseudo || ["before", "after"].includes(pseudo)) continue;
        if (pseudo === "selection") continue; // a state this check doesn't enter
        const base = sel.slice(0, sel.lastIndexOf("::")).trim() || "*";
        let hosts;
        try { hosts = [...document.querySelectorAll(base)]; } catch (_e) { out.unread.push({ where: sel.trim(), why: "a selector the check can't match" }); continue; }
        hosts = hosts.filter((h) => elements.includes(h));
        if (!hosts.length) continue;
        const props = ["color", "background-color", "background-image", "background", "border-color", "-webkit-text-fill-color"].filter((p) => rule.style.getPropertyValue(p));
        if (!props.length) continue;
        if (TEXT_PSEUDO.test(sel)) { out.unread.push({ where: sel.trim(), why: "text styled through ::" + pseudo }); continue; }
        for (const h of hosts) {
          const box = pageBox(h.getBoundingClientRect()), isStuck = stuck(h);
          const VOID = new Set(["INPUT", "IMG", "BR", "HR", "AREA", "BASE", "COL", "EMBED", "LINK", "META", "SOURCE", "TRACK", "WBR"]);
          // Inside the host, so the host's own custom properties apply; a
          // void element can't hold it, so beside it there.
          (VOID.has(h.tagName) ? h.parentElement : h).appendChild(probe);
          for (const p of props) {
            const v = rule.style.getPropertyValue(p);
            probe.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
            // The host's custom properties, so a var() set on the host itself
            // resolves as it does in the pseudo-element.
            const hcs = getComputedStyle(h);
            for (let i = 0; i < hcs.length; i++) if (hcs[i].startsWith("--")) probe.style.setProperty(hcs[i], hcs.getPropertyValue(hcs[i]));
            const target = p.startsWith("background") ? "background" : p === "border-color" ? "border-color" : "color";
            probe.style.setProperty(target, v);
            const pc = getComputedStyle(probe);
            const raw = target === "background" ? [pc.backgroundColor, pc.backgroundImage] : [target === "color" ? pc.color : pc.borderTopColor];
            const empty = target === "background" && (pc.backgroundImage === "none") && (parse(pc.backgroundColor) || [0, 0, 0, 0])[3] === 0;
            if (empty && !/^\s*(none|transparent|initial|unset|inherit|revert)\s*$/i.test(v) && /var\(|gradient|#|rgb|color|[a-z]/i.test(v))
              out.unread.push({ where: sel.trim(), why: "a colour it couldn't resolve: " + v.slice(0, 50) });
            for (const r of raw) {
              if (!r || r === "none") continue;
              const list = /gradient\(/.test(r) ? stopsOf(r) : [parse(r)];
              if (!list || list.some((x) => !x || x.unparsed)) { out.unread.push({ where: sel.trim(), why: "a colour this check doesn't read: " + r.slice(0, 50) }); continue; }
              for (const c of list) if (c[3] > 0) { const s = shown(h, c); if (s) out.paints.push({ role: "::" + pseudo, where: sel.trim(), c: s, box, stuck: isStuck }); }
            }
          }
        }
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules); } catch (e) { out.unread.push({ where: "a style sheet", why: "its rules can't be read: " + e.message }); }
  }
  probe.remove();

  // 2. Every piece of text, with what is behind it at three points across
  //    its first line, measured with the text scrolled to the middle of the
  //    window.
  const blocks = new Map(), owns = new Map();
  const MATHML = "http://www.w3.org/1998/Math/MathML";
  // The box an element is laid out in: its parent, or past display: contents.
  function layoutParent(e) {
    let p = e.parentElement;
    while (p && p.parentElement && getComputedStyle(p).display === "contents") p = p.parentElement;
    return p;
  }
  // Whether a box draws one line: every line fragment of its text overlaps
  // the first by at least half the shorter one's height. Text clipped away
  // for screen readers is left out, as it is everywhere else here.
  function drawsOneLine(e) {
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let first = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || clipped(n.parentElement)) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width <= 1 || r.height <= 1) continue;
        if (!first) { first = r; continue; }
        const overlap = Math.min(first.bottom, r.bottom) - Math.max(first.top, r.top);
        if (overlap < 0.5 * Math.min(first.height, r.height)) return false;
      }
    }
    return true;
  }
  // Whether no piece of text in a box wraps onto a second line: each text's
  // own line fragments overlap its first by at least half the shorter one's
  // height. A tile with a caption, an annotation or limits stacked over or
  // under its glyph passes; a card with a paragraph that wraps doesn't.
  function noTextWraps(e) {
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || clipped(n.parentElement)) continue;
      range.selectNodeContents(n);
      let first = null;
      for (const r of range.getClientRects()) {
        if (r.width <= 1 || r.height <= 1) continue;
        if (!first) { first = r; continue; }
        const overlap = Math.min(first.bottom, r.bottom) - Math.max(first.top, r.top);
        if (overlap < 0.5 * Math.min(first.height, r.height)) return false;
      }
    }
    return true;
  }
  // A flex-row or grid item is on the line its row draws when it draws one
  // line itself or its texts don't wrap (stacked short parts). Remembered
  // for the rest of this reading, which is one layout.
  const onRowCache = new Map();
  function onRowLine(e) {
    if (!onRowCache.has(e)) onRowCache.set(e, drawsOneLine(e) || noTextWraps(e));
    return onRowCache.get(e);
  }
  function isRowItem(e) {
    if (getComputedStyle(e).display === "contents") return false;
    const p = layoutParent(e);
    if (!p) return false;
    const pd = getComputedStyle(p);
    return (pd.display === "flex" && /^row/.test(pd.flexDirection)) || pd.display === "grid";
  }
  // Whether text sits in a box nested inside b: a block, an inline-block
  // (or inline flex, grid or table), a ruby annotation, or a box taken out
  // of the flow (absolutely placed or fixed).
  function nestedIn(n, b) {
    for (let e = n.parentElement; e && e !== b; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (!/^(inline$|contents|ruby$|ruby-base)/.test(cs.display) || /^(absolute|fixed)$/.test(cs.position)) return true;
    }
    return false;
  }
  // Whether a text's line holds together: every piece of text that a box
  // lays out itself (its own inline content, nested boxes left out) and
  // that has a fragment on that line keeps all its fragments on it. A glyph
  // alone on its line before a <br> holds; a word in a paragraph that wraps
  // doesn't. The fragments of each box's own text are measured once per
  // box, relative to the top of its content (so neither a scroll of the
  // page nor one of the box itself moves them; only heights are compared,
  // so a sideways scroll doesn't matter), since this is asked about every
  // text in a box: measured each time, the cost would grow with the square
  // of the texts in it.
  const holdsCache = new Map();
  function ownFragments(b) {
    const o = b.getBoundingClientRect();
    const key = `${o.width},${o.height}`;
    const c = holdsCache.get(b);
    if (c && c.key === key) return { o, frags: c.frags };
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const frags = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || clipped(n.parentElement) || nestedIn(n, b)) continue;
      range.selectNodeContents(n);
      const rs = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1)
        .map((r) => ({ top: r.top - o.top + b.scrollTop, bottom: r.bottom - o.top + b.scrollTop, height: r.height }));
      if (rs.length) frags.push(rs);
    }
    holdsCache.set(b, { key, frags });
    return { o, frags };
  }
  function lineHolds(b, line) {
    const { o, frags } = ownFragments(b);
    const top = line.top - o.top + b.scrollTop, bottom = line.bottom - o.top + b.scrollTop;
    const on = (r) => Math.min(bottom, r.bottom) - Math.max(top, r.top) >= 0.5 * Math.min(line.height, r.height);
    for (const rs of frags) if (rs.some(on) && !rs.every(on)) return false;
    return true;
  }
  // Where, in page coordinates, the text in an item that wraps onto a
  // second line begins and ends: the top of the highest such text and the
  // bottom of the lowest (Infinity and -Infinity if none). Text taken out
  // of the flow inside the item is left out.
  const wrapCache = new Map();
  function wrapSpan(item) {
    if (wrapCache.has(item)) return wrapCache.get(item);
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let top = Infinity, bottom = -Infinity;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || clipped(n.parentElement)) continue;
      let out = false;
      for (let e = n.parentElement; e && e !== item; e = e.parentElement)
        if (/^(absolute|fixed)$/.test(getComputedStyle(e).position)) { out = true; break; }
      if (out) continue;
      range.selectNodeContents(n);
      const rs = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      const f = rs[0];
      if (rs.some((r) => Math.min(f.bottom, r.bottom) - Math.max(f.top, r.top) < 0.5 * Math.min(f.height, r.height))) {
        top = Math.min(top, Math.min(...rs.map((r) => r.top)) + scrollY);
        bottom = Math.max(bottom, Math.max(...rs.map((r) => r.bottom)) + scrollY);
      }
    }
    const span = { top, bottom };
    wrapCache.set(item, span);
    return span;
  }
  // A text leads a flex-row or grid item that holds text that wraps (a glyph
  // over or under a long caption, a card's heading over its paragraph) when
  // its line holds together and lies above all the text there that wraps,
  // or below it (no more than half a line into it). Such a text is on the
  // row's line.
  function leadsItem(item, b, box) {
    if (!lineHolds(b, box)) return false;
    const t = box.top + scrollY, w = wrapSpan(item);
    return t < w.top + 0.5 * box.height || t > w.bottom - 0.5 * box.height;
  }
  function partOfLine(e) {
    if (/^(inline|contents)/.test(getComputedStyle(e).display)) return true;
    if (e.namespaceURI === MATHML) return true;
    if (e instanceof SVGElement && !(e instanceof SVGSVGElement)) return true;
    const p = layoutParent(e);
    if (!p) return false;
    const pd = getComputedStyle(p);
    // (The items of an inline flex or grid need no clause here: the walk
    // below goes on from any inline-level box a block sits in.)
    // The items of a flex row or of a grid are part of the line they sit in
    // when each draws one line itself (a formula of tiles, a row of labels)
    // or its texts don't wrap (a tile with a caption or limits), but not
    // when they hold text that wraps (page columns, cards with a paragraph).
    if ((pd.display === "flex" && /^row/.test(pd.flexDirection)) || pd.display === "grid") return onRowLine(e);
    return false;
  }
  // A flex-row or grid item on its row's line, such as a tile of a formula:
  // the blocks inside it (a glyph set as a block, a column of a tile, a
  // caption) are on that line too.
  function oneLineItem(a) { return isRowItem(a) && onRowLine(a); }
  const TEXT_INPUTS = new Set(["text", "search", "email", "url", "tel", "number", "password", "date", "time", "datetime-local", "month", "week"]);
  const BUTTON_INPUTS = new Set(["submit", "button", "reset", "file", "color"]);
  for (const el of elements) {
    if (scope && !el.closest(scope)) continue;
    const where = name(el);
    const type = (el.type || "").toLowerCase();
    if (el.tagName === "TEXTAREA" || el.tagName === "SELECT" ||
        (el.tagName === "INPUT" && ((TEXT_INPUTS.has(type) && (el.value || el.placeholder)) || BUTTON_INPUTS.has(type)))) {
      out.unread.push({ where, why: "text in a form control" }); continue;
    }
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent)
      .join("").replace(/\s+/g, " ").trim();
    if (!own) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "contents") { out.unread.push({ where, text: own.slice(0, 60), why: "text in a display: contents element" }); continue; }
    // Text is read where it shows, which can be outside a tiny element's
    // box; text with no visible line at all is skipped.
    const range = document.createRange();
    let shows = false;
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) {
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) shows = true;
    }
    if (!shows) continue;
    const col = letters(el, cs);
    if (!col || col.unparsed) { out.unread.push({ where, text: own, why: "text colour " + (col && col.unparsed) }); continue; }
    const fg = filtered(el, col);
    if (!fg) { out.unread.push({ where, text: own, why: "a filter this check doesn't model" }); continue; }
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const box = textBox(el);
    const y = box.top + box.height / 2;
    const xs = [box.left + Math.min(2, box.width / 2), box.left + box.width / 2, box.right - Math.min(2, box.width / 2)];
    let pairs = [], why = null;
    for (const x of xs) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { why = "text outside the window"; break; }
      const b = pairsAt(el, fg, x, y);
      if (b.unknown) { why = b.unknown; break; }
      pairs = pairs.concat(b.pairs);
    }
    if (why) { out.unread.push({ where, text: own.slice(0, 60), why }); continue; }
    const scale = scaleOf(el);
    // Its first line in page coordinates and the block it sits in, so two
    // pieces of text can be told to share a line (a red symbol and a blue
    // one in one formula).
    // The line context is the nearest ancestor that isn't part of a line:
    // inline elements are, and so are the parts of a MathML formula, the
    // pieces of one SVG drawing, the items of an inline flex or grid, and
    // the items of a flex row or a grid that each draw one line or whose
    // texts don't wrap (all of which the browser treats as blocks). A block
    // inside an inline-level box (an inline-block, an inline flex or grid),
    // or inside a flex-row or grid item on its row's line, is still on the
    // line that box sits in, so the walk goes on from that box.
    // And a text that leads the nearest flex-row or grid item holding text
    // that wraps (above) is on that item's row line: the walk goes on from
    // the row. Only the nearest such item is tried, and then the row it
    // leads into if that is an item too, so a short line deep in a page
    // column doesn't join the whole page.
    let blk = el, ownBlk = null, tried = false;
    for (;;) {
      while (blk.parentElement && partOfLine(blk)) blk = blk.parentElement;
      if (!ownBlk) ownBlk = blk;
      let up = null;
      for (let a = blk; a && a !== document.body; a = a.parentElement) {
        if (a !== blk && (/^inline/.test(getComputedStyle(a).display) || oneLineItem(a))) { up = a; break; }
        if (!tried && isRowItem(a) && !onRowLine(a)) {
          tried = true;
          // After a lead, the row may itself be an item of a larger row (a
          // group of tiles in a formula), which is tried in its turn.
          if (leadsItem(a, ownBlk, box)) { up = layoutParent(a); if (up && isRowItem(up)) tried = false; break; }
        }
      }
      if (!up || up === document.body) break;
      blk = up;
    }
    if (!blocks.has(blk)) blocks.set(blk, blocks.size + 1);
    out.texts.push({
      where, text: own.slice(0, 60), fg, pairs,
      // Its first line's sides too, and whether that line holds together
      // (no text on it wraps onto another), for the side-by-side test.
      line: { top: box.top + scrollY, bottom: box.bottom + scrollY, left: box.left + scrollX,
        right: box.right + scrollX, holds: lineHolds(ownBlk, box), block: blocks.get(blk),
        own: owns.get(ownBlk) || (owns.set(ownBlk, owns.size + 1), owns.size) },
      size: num(cs.fontSize) * scale, weight: num(cs.fontWeight) || 400,
      code: !!el.closest("code, pre, kbd, samp"),
      logotype: !!el.closest("[data-logotype]"),
    });
  }
  hit.remove();
  scrollTo({ left: 0, top: 0, behavior: "instant" });
  return out;
}
