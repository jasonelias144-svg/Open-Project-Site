// Runs inside the page (tools/check_colours.cjs passes it to Playwright).
// Returns every visible piece of text with its rendered colour and the
// colours that may be behind it, and every colour the page paints with the
// box it paints. Rendered means with the CSS filters (saturate only) and the
// opacity of the element and its ancestors applied, as the page shows them.
(scope) => {
  "use strict";
  // scope: a selector; when given, only text inside it is measured (the
  // colours painted are always the whole page's).
  const out = { texts: [], paints: [], unread: [] };
  const num = (s) => parseFloat(s);
  const hit = document.createElement("style");
  // elementsFromPoint skips elements a click passes through; while measuring,
  // every element takes clicks, so every painted layer is found.
  hit.textContent = "*{pointer-events:auto !important}";
  document.head.appendChild(hit);

  function parse(c) {
    if (!c) return null;
    c = c.trim();
    let m = c.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(num);
      return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1];
    }
    m = c.match(/^color\(srgb\s+([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s\/]+/).filter(Boolean).map(num);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    if (c === "transparent") return [0, 0, 0, 0];
    return { unparsed: c };
  }
  // saturate(s), as the Filter Effects specification defines it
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
    for (const [name, arg] of fl) {
      if (name !== "saturate") return null; // a filter this check doesn't model
      c = saturate(c, num(arg) * (arg.trim().endsWith("%") ? 0.01 : 1));
    }
    return c;
  }
  function over(top, bottom) { // source-over onto an opaque colour
    const a = top[3];
    return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a),
            top[2] * a + bottom[2] * (1 - a), 1];
  }
  function stopsOf(img) {
    const cs = [];
    const re = /(rgba?\([^)]*\)|color\(srgb[^)]*\))/g;
    let m;
    while ((m = re.exec(img))) cs.push(parse(m[1]));
    return cs;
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
  // The filters and opacity that apply to everything el paints.
  function context(el) {
    let filters = [], opacity = 1;
    for (const a of chain(el)) {
      const c = getComputedStyle(a);
      filters = filters.concat(filtersOf(c));
      opacity *= num(c.opacity);
    }
    return { filters, opacity };
  }
  function rendered(el, colour) {
    const { filters, opacity } = context(el);
    const c = applyFilters(colour, filters);
    return c ? [c[0], c[1], c[2], c[3] * opacity] : null;
  }
  // What one element paints behind text: its background colour, then its
  // gradient (any one of whose stops may be under the text).
  function layerOf(e) {
    const cs = getComputedStyle(e);
    const layers = [];
    const bc = parse(cs.backgroundColor);
    if (bc && bc.unparsed) return { unknown: "background colour " + bc.unparsed + " on " + name(e) };
    if (bc && bc[3] > 0) {
      const c = rendered(e, bc);
      if (!c) return { unknown: "filter " + cs.filter + " on " + name(e) };
      layers.push([c]);
    }
    const img = cs.backgroundImage;
    if (img && img !== "none") {
      if (/url\(/.test(img)) return { unknown: "background image on " + name(e) };
      const stops = stopsOf(img);
      if (!stops.length || stops.some((x) => !x || x.unparsed)) return { unknown: "background " + img.slice(0, 60) + " on " + name(e) };
      const alts = [];
      for (const x of stops) {
        const c = rendered(e, x);
        if (!c) return { unknown: "filter " + cs.filter + " on " + name(e) };
        alts.push(c);
      }
      layers.push(alts);
    }
    return { layers };
  }
  // The colours that may be behind el's text at (x, y): every element painted
  // under the text there, bottom up, over the white of the canvas.
  function backgroundsAt(el, x, y) {
    const stack = document.elementsFromPoint(x, y).filter((e) => !e.closest(".grain"));
    const i = stack.indexOf(el);
    if (i < 0) return { unknown: "something covers the text, or it is clipped" };
    let cands = [[1, 1, 1, 1]];
    for (const e of stack.slice(i).reverse()) {
      const L = layerOf(e);
      if (L.unknown) return { unknown: L.unknown };
      for (const alts of L.layers) {
        const next = [];
        for (const c of cands) for (const a of alts) next.push(over(a, c));
        cands = next;
      }
    }
    return { colours: cands };
  }
  function hidden(el) {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return true;
    if (getComputedStyle(el).visibility !== "visible") return true;
    for (const e of chain(el)) {
      const c = getComputedStyle(e);
      if (num(c.opacity) === 0) return true;
      if (c.clipPath && /inset\(50%/.test(c.clipPath)) return true;
      if (c.clip && /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(c.clip)) return true;
    }
    return false;
  }
  function textBox(el) {
    const range = document.createRange();
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) {
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) return r;
    }
    return el.getBoundingClientRect();
  }
  const pageBox = (r) => ({ left: r.left + scrollX, top: r.top + scrollY, right: r.right + scrollX, bottom: r.bottom + scrollY });

  const elements = [...document.querySelectorAll("body *")].filter((el) =>
    !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName) &&
    getComputedStyle(el).display !== "none" && !hidden(el) && !el.closest(".grain"));

  // 1. Every colour painted, with its box in page coordinates (at the top of
  //    the page, so a sticky header is where a visitor first sees it).
  scrollTo(0, 0);
  for (const el of elements) {
    const cs = getComputedStyle(el);
    const box = pageBox(el.getBoundingClientRect());
    const paint = (role, raw, b) => {
      const p = parse(raw);
      if (!p) return;
      if (p.unparsed) { out.unread.push({ where: name(el), why: role + " colour " + p.unparsed }); return; }
      if (p[3] === 0) return;
      const r = rendered(el, p);
      if (!r) { out.unread.push({ where: name(el), why: role + " under filter " + cs.filter }); return; }
      out.paints.push({ role, where: name(el), c: r, box: b || box });
    };
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) paint("text", el instanceof SVGElement ? cs.fill : cs.color, pageBox(textBox(el)));
    paint("background", cs.backgroundColor);
    if (cs.backgroundImage && cs.backgroundImage !== "none") {
      if (/url\(/.test(cs.backgroundImage)) out.unread.push({ where: name(el), why: "background image" });
      for (const s of stopsOf(cs.backgroundImage)) if (s && !s.unparsed && s[3] > 0) {
        const r = rendered(el, s);
        if (r) out.paints.push({ role: "background", where: name(el), c: r, box });
      }
    }
    for (const side of ["Top", "Right", "Bottom", "Left"])
      if (num(cs["border" + side + "Width"]) > 0 && cs["border" + side + "Style"] !== "none")
        paint("border", cs["border" + side + "Color"]);
    if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) {
      if (cs.fill && cs.fill !== "none" && !/url\(/.test(cs.fill)) paint("svg fill", cs.fill);
      if (cs.stroke && cs.stroke !== "none" && !/url\(/.test(cs.stroke)) paint("svg stroke", cs.stroke);
    }
    for (const pseudo of ["::before", "::after"]) {
      const ps = getComputedStyle(el, pseudo);
      if (!ps.content || ps.content === "none" || ps.content === "normal") continue;
      if (ps.content !== '""') out.unread.push({ where: name(el) + pseudo, why: "text in a pseudo-element: " + ps.content.slice(0, 40) });
      const p = parse(ps.backgroundColor);
      if (p && !p.unparsed && p[3] > 0 && num(ps.opacity) > 0) {
        const r = rendered(el, [p[0], p[1], p[2], p[3] * num(ps.opacity)]);
        if (r) out.paints.push({ role: "background", where: name(el) + pseudo, c: r, box });
      }
    }
    if (el.tagName === "IMG" || el.tagName === "VIDEO" || el.tagName === "IFRAME")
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
          const r = rendered(el, [(k >> 16) / 255, ((k >> 8) & 255) / 255, (k & 255) / 255, 1]);
          if (r) out.paints.push({ role: "canvas", where: name(el), c: r, box });
        }
      } catch (e) { out.unread.push({ where: name(el), why: "canvas pixels: " + e.message }); }
    }
  }

  // 2. Every piece of text, with what is behind it at three points across
  //    its first line, measured with the text scrolled to the middle of the
  //    window.
  for (const el of elements) {
    if (scope && !el.closest(scope)) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent)
      .join("").replace(/\s+/g, " ").trim();
    if (!own) continue;
    const cs = getComputedStyle(el);
    const where = name(el);
    const col = parse(el instanceof SVGElement ? cs.fill : cs.color);
    if (!col || col.unparsed) { out.unread.push({ where, text: own, why: "text colour " + (col && col.unparsed) }); continue; }
    const fg = rendered(el, col);
    if (!fg) { out.unread.push({ where, text: own, why: "a filter this check doesn't model" }); continue; }
    el.scrollIntoView({ block: "center", inline: "center" });
    const box = textBox(el);
    const y = box.top + box.height / 2;
    const xs = [box.left + Math.min(2, box.width / 2), box.left + box.width / 2, box.right - Math.min(2, box.width / 2)];
    let bgs = [], why = null;
    for (const x of xs) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { why = "text outside the window"; break; }
      const b = backgroundsAt(el, x, y);
      if (b.unknown) { why = b.unknown; break; }
      bgs = bgs.concat(b.colours);
    }
    if (why) { out.unread.push({ where, text: own.slice(0, 60), why }); continue; }
    out.texts.push({
      where, text: own.slice(0, 60), fg, bgs,
      size: num(cs.fontSize), weight: num(cs.fontWeight) || 400,
      code: !!el.closest("code, pre, kbd, samp"),
      logotype: !!el.closest("[data-logotype]"),
      picture: !!el.closest('[aria-hidden="true"], [role="img"]'),
    });
  }
  hit.remove();
  scrollTo(0, 0);
  return out;
}
