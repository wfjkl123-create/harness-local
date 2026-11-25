import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyPostproductionSvg, assertPostproductionTextDescriptor } from '../../src/domain/postproduction-text-layer.js';
import { assertAssetVisualAudit, REQUIRED_VISUAL_CHECKS } from '../../src/domain/asset-visual-audit.js';

const copy = '不要再穿内裤了，太落后了';
const svg = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 300"><title>${copy}</title><rect width="900" height="300" fill="#af2227"/><g fill="white" font-size="72">${body}</g></svg>`;
const body = '<text x="450" y="75">不要再穿内裤了</text><text x="450" y="225">太落后了</text>';
const declared = { kind: 'editable_static_svg_text_v1', exactCopy: copy, separatorPolicy: 'linebreak_at_declared_comma', requiredRows: ['不要再穿内裤了', '太落后了'], readingOrder: [0, 1],
  storyPlanId: 'story', storyPlanSha256: 'a'.repeat(64), segmentId: 'segment-001',
  geometry: { viewBox: [0, 0, 900, 300], textNodes: [{ x: 450, y: 75, fontSize: 72 }, { x: 450, y: 225, fontSize: 72 }] } };

test('actual editable text, not title, proves copy with comma/space/line normalization', () => {
  const proof = verifyPostproductionSvg(svg(body), declared);
  assert.equal(proof.actualCopy, '不要再穿内裤了太落后了');
  assert.equal(proof.dynamicCompositingApproved, false);
  assert.throws(() => verifyPostproductionSvg(svg(body.replace('内裤', '染发剂')), declared), /actual rows|actual text nodes/);
  assert.throws(() => verifyPostproductionSvg(svg(''), declared), /incomplete/);
  assert.throws(() => verifyPostproductionSvg(svg(body), { ...declared, readingOrder: [1, 0] }), /reading order/);
  assert.throws(() => verifyPostproductionSvg(svg(body.replace('y="75"', 'y="85"')), declared), /geometry/);
});

test('rejects executable, externally linked, hidden and occluding SVG content', () => {
  for (const unsafe of [
    svg(body + '<script>alert(1)</script>'), svg(body + '<foreignObject/>'),
    svg(body + '<image href="https://example.com/brand.png"/>'), svg(body.replace('<text ', '<text style="display:none" ')),
    svg(body.replace('<text ', '<text onload="alert(1)" ')), svg(body).replace('fill="white"', 'fill="url(https://example.com)"'),
    svg(body + '<rect width="900" height="300" fill="black"/>'),
    svg(body.replace('x="450"', 'x="9000"')), svg(body).replace('viewBox=', 'width="0" viewBox='), '<!DOCTYPE svg>' + svg(body)
  ]) assert.throws(() => verifyPostproductionSvg(unsafe, declared));
});

test('six approved rows preserve comma position; title cannot supply missing punctuation', () => {
  const rows = ['不要', '再穿', '内裤', '了，', '太落', '后了'];
  const texts = rows.map((row, i) => `<text x="450" y="${30 + i * 40}">${row}</text>`).join('');
  const d = { ...declared, separatorPolicy: 'strict_copy', requiredRows: rows, readingOrder: rows.map((_, i) => i),
    geometry: { viewBox: [0, 0, 900, 300], textNodes: rows.map((_, i) => ({ x: 450, y: 30 + i * 40, fontSize: 72 })) } };
  assert.equal(verifyPostproductionSvg(svg(texts), d).actualCopy, copy);
  assert.throws(() => verifyPostproductionSvg(svg(texts.replace('了，', '了')), d), /approved rows|exact declared copy/);
  assert.throws(() => verifyPostproductionSvg(svg(texts.replace('了，', '，了')), d), /approved rows|exact declared copy/);
  assert.throws(() => verifyPostproductionSvg(svg(texts.replace('内裤', '内，裤')), d), /approved rows|exact declared copy/);
  assert.throws(() => verifyPostproductionSvg(svg(body), { ...declared, separatorPolicy: 'strict_copy' }), /exact declared copy/);
});

test('post layer requires zero identities and independent static audit; generic prop views remain required', () => {
  const asset = { assetType: 'postproduction_text_layer_v1', mediaKind: 'svg', postproductionText: declared };
  assertPostproductionTextDescriptor(asset);
  assert.throws(() => assertPostproductionTextDescriptor({ ...asset, generationInputAllowed: true }), /excluded/);
  const audit = { ...asset, id: 'audit', kind: 'asset_visual_audit', assetId: 'layer', assetRevision: 1, assetSha256: 'b'.repeat(64),
    decision: 'PASS', inspectionMode: 'multimodal_pixels', inspectorContextMode: 'clean_zero_context', inspectorTaskId: 'independent',
    observedIdentityCount: 0, blockerCount: 0, reviewedAt: new Date().toISOString(),
    checks: REQUIRED_VISUAL_CHECKS.postproduction_text_layer_v1.map(id => ({ id, result: 'PASS', evidence: 'static-only fixture evidence' })) };
  const context = { postproductionTextProof: { ...verifyPostproductionSvg(svg(body), declared), assetSha256: audit.assetSha256, postproductionText: declared } };
  assert.equal(assertAssetVisualAudit(audit, context).decision, 'PASS');
  assert.throws(() => assertAssetVisualAudit(audit), /actual SVG/);
  assert.throws(() => assertAssetVisualAudit({ ...audit, observedIdentityCount: 1 }, context), /identity authority/);
  assert.throws(() => assertAssetVisualAudit({ ...audit, assetType: 'story_prop' }), /required visual check/);
});
