export const POSTPRODUCTION_TEXT_PROFILE = 'postproduction_text_layer_v1';
const SHA = /^[a-f0-9]{64}$/;
const allowedTags = new Set(['svg', 'title', 'rect', 'g', 'text']);
const allowedAttrs = new Set(['xmlns', 'viewBox', 'width', 'height', 'x', 'y', 'fill', 'font-family', 'font-size', 'text-anchor', 'dominant-baseline']);
const normalized = value => value.normalize('NFKC').replace(/\s/gu, '');
function decode(value) {
  if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(value)) throw new Error('SVG contains malformed entities');
  return value.replace(/&([^;]+);/g, (_, entity) => {
    const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (named[entity]) return named[entity];
    if (/^#(?:[0-9]+|x[0-9a-fA-F]+)$/.test(entity)) {
      const n = entity[1] === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      if (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)) return String.fromCodePoint(n);
    }
    throw new Error('SVG contains an unsupported entity');
  });
}
function number(value, field) {
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value ?? '')) throw new Error(`SVG ${field} must be a static number`);
  return Number(value);
}
export function assertPostproductionTextDescriptor(value) {
  if (value.assetType !== POSTPRODUCTION_TEXT_PROFILE || value.mediaKind !== 'svg'
    || value.generationInputAllowed === true || value.postproductionText?.kind !== 'editable_static_svg_text_v1') {
    throw new Error('postproduction text must be an editable SVG, excluded from model media');
  }
  const p = value.postproductionText;
  if (p.separatorPolicy !== undefined && !['strict_copy', 'linebreak_at_declared_comma'].includes(p.separatorPolicy)) {
    throw new Error('postproduction text separator policy is invalid');
  }
  if (p.requiredRows !== undefined && (!Array.isArray(p.requiredRows) || !p.requiredRows.length
    || p.requiredRows.some(row => typeof row !== 'string' || !row))) throw new Error('postproduction required rows are invalid');
  if (typeof p.exactCopy !== 'string' || !normalized(p.exactCopy)
    || !Array.isArray(p.readingOrder) || !p.readingOrder.length
    || p.readingOrder.some(n => !Number.isInteger(n) || n < 0)
    || new Set(p.readingOrder).size !== p.readingOrder.length
    || typeof p.storyPlanId !== 'string' || !p.storyPlanId || !SHA.test(p.storyPlanSha256 ?? '')
    || typeof p.segmentId !== 'string' || !p.segmentId || !p.geometry) {
    throw new Error('postproduction text requires exact copy, reading order, geometry and locked story binding');
  }
  return p;
}
export function samePostproductionText(a, b) {
  if (!a || !b) return false;
  const canonical = v => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
  return canonical(a) === canonical(b);
}

// A deliberately narrow static-SVG parser: no browser execution, entities,
// selectors, CSS, embedded images, links, animation or optional hidden layers.
export function verifyPostproductionSvg(svg, declared) {
  if (typeof svg !== 'string' || /<!|<\?|\u0000/.test(svg)) throw new Error('SVG declarations or executable markup are forbidden');
  const stack = [], nodes = [];
  let offset = 0, viewBox, rootCount = 0, backgroundSeen = false;
  const tokens = /<\/?([A-Za-z][A-Za-z0-9:-]*)([^<>]*)>/g;
  let match;
  while ((match = tokens.exec(svg))) {
    const content = svg.slice(offset, match.index);
    if (content.includes('<')) throw new Error('malformed SVG markup');
    if (content.trim() && !['text', 'title'].includes(stack.at(-1)?.tag)) throw new Error('unexpected SVG content');
    if (stack.at(-1)?.tag === 'text') stack.at(-1).text += decode(content);
    const tag = match[1], closing = match[0].startsWith('</'), selfClosing = /\/\s*>$/.test(match[0]);
    if (!allowedTags.has(tag)) throw new Error(`SVG tag ${tag} is forbidden`);
    if (closing) {
      if (match[2].trim() || stack.at(-1)?.tag !== tag) throw new Error('SVG nesting is invalid');
      const node = stack.pop();
      if (tag === 'text') nodes.push({ x: node.x, y: node.y, fontSize: node.fontSize, text: node.text });
    } else {
      if (stack.at(-1)?.tag === 'text' || stack.at(-1)?.tag === 'title') throw new Error('nested content inside SVG text/title is forbidden');
      const attrs = {}, raw = match[2].replace(/\/\s*$/, '');
      const attrPattern = /\s+([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy;
      let at = 0;
      while (at < raw.length && raw.slice(at).trim()) {
        attrPattern.lastIndex = at;
        const a = attrPattern.exec(raw);
        if (!a || !allowedAttrs.has(a[1]) || a[1] in attrs) throw new Error('SVG has forbidden or malformed attributes');
        attrs[a[1]] = decode(a[2] ?? a[3]); at = attrPattern.lastIndex;
      }
      if (Object.values(attrs).some(v => /url\s*\(|https?:|javascript:|data:/i.test(v))) {
        // The root namespace is the sole non-fetching URI permitted.
        if (!(Object.keys(attrs).filter(k => /url\s*\(|https?:|javascript:|data:/i.test(attrs[k])).every(k => k === 'xmlns')
          && attrs.xmlns === 'http://www.w3.org/2000/svg')) throw new Error('SVG external references are forbidden');
      }
      if (tag === 'svg') {
        if (stack.length || ++rootCount !== 1 || attrs.xmlns !== 'http://www.w3.org/2000/svg') throw new Error('SVG must have exactly one static root');
        viewBox = attrs.viewBox?.trim().split(/\s+/).map(v => number(v, 'viewBox'));
        if (viewBox?.length !== 4 || viewBox[0] !== 0 || viewBox[1] !== 0 || viewBox[2] <= 0 || viewBox[3] <= 0) throw new Error('SVG viewBox is invalid');
        if ((attrs.width !== undefined && number(attrs.width, 'root width') !== viewBox[2])
          || (attrs.height !== undefined && number(attrs.height, 'root height') !== viewBox[3])) throw new Error('SVG root viewport must preserve native viewBox dimensions');
      } else if (!stack.length) throw new Error('SVG elements must be inside the root');
      if (tag === 'rect') {
        if (backgroundSeen || nodes.length || stack.some(n => n.tag === 'text')) throw new Error('SVG may only have one background before text');
        if (number(attrs.width, 'rect width') !== viewBox[2] || number(attrs.height, 'rect height') !== viewBox[3]
          || number(attrs.x ?? '0', 'rect x') !== 0 || number(attrs.y ?? '0', 'rect y') !== 0) throw new Error('SVG background geometry changed');
        backgroundSeen = true;
      }
      const inherited = stack.at(-1) ?? {};
      const node = { tag, text: '', fill: attrs.fill ?? inherited.fill ?? 'black', fontSize: attrs['font-size'] === undefined ? inherited.fontSize : number(attrs['font-size'], 'font-size') };
      if (!/^(?:#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?|white|black|red)$/.test(node.fill)) throw new Error('SVG paint must be static and visible');
      if (tag === 'text') {
        node.x = number(attrs.x, 'text x'); node.y = number(attrs.y, 'text y');
        if (!Number.isFinite(node.fontSize) || node.fontSize <= 0 || node.x <= 0 || node.y <= 0 || node.x >= viewBox[2] || node.y >= viewBox[3]) throw new Error('SVG text is invisible or outside the canvas');
        if (selfClosing) throw new Error('SVG text node must contain actual editable text');
      }
      if (!selfClosing) stack.push(node);
    }
    offset = tokens.lastIndex;
  }
  if (stack.length || rootCount !== 1 || svg.slice(offset).trim() || !nodes.length || !backgroundSeen) throw new Error('SVG document is incomplete');
  const order = nodes.map((node, index) => ({ ...node, index })).sort((a, b) => a.y - b.y || a.x - b.x).map(n => n.index);
  if (!samePostproductionText(order, declared.readingOrder)) throw new Error('SVG declared reading order does not match actual row geometry');
  const actualCopy = order.map(i => nodes[i].text).join('');
  const rows = [];
  for (const i of order) {
    if (!rows.length || rows.at(-1).y !== nodes[i].y) rows.push({ y: nodes[i].y, text: '' });
    rows.at(-1).text += nodes[i].text;
  }
  if (declared.requiredRows && !samePostproductionText(rows.map(r => normalized(r.text)), declared.requiredRows.map(normalized))) {
    throw new Error('SVG actual rows differ from the approved rows or punctuation');
  }
  let comparableCopy = actualCopy;
  if (declared.separatorPolicy === 'linebreak_at_declared_comma') {
    const expectedParts = declared.exactCopy.normalize('NFKC').split(',');
    if (expectedParts.length !== 2 || rows.length !== 2
      || rows.some((r, i) => normalized(r.text) !== normalized(expectedParts[i]))) {
      throw new Error('SVG linebreak must replace only the declared comma at its exact phrase boundary');
    }
    comparableCopy = rows.map(r => r.text).join(',');
  }
  if (normalized(comparableCopy) !== normalized(declared.exactCopy)) throw new Error('SVG actual text nodes do not match exact declared copy');
  const geometry = { viewBox, textNodes: nodes.map(({ x, y, fontSize }) => ({ x, y, fontSize })) };
  if (!samePostproductionText(geometry, declared.geometry)) throw new Error('SVG declared static geometry does not match actual content');
  return { actualCopy, geometry, readingOrder: order, dynamicCompositingApproved: false };
}
