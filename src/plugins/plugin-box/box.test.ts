import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SvgDocument } from '../../public.ts';
import { BoxProvider, BoxAttributes, BoxTypeLabel } from './index.ts';

const provider = new BoxProvider();
const values = ['120', '100', '160', '60', '开始'];

test('box template, decoration and attributes need no built-in plugins', () => {
  const document = new SvgDocument();
  const shape = provider.create('n1', values);
  document.add(shape);
  const context = { document, shape };
  const marker = new BoxTypeLabel();
  const handler = new BoxAttributes();
  assert.equal(marker.decorate(context), '(box)');
  assert.equal(marker.decorate({ document }), '');
  assert.equal(marker.decorate({ document, shape: shape.part('rect') }), '');
  assert.equal(shape.summary(), 'g#n1');
  assert.equal(shape.part('label').summary(), 'text#n1-label x=140 y=135 "开始"');
  assert.equal(handler.handles(context, 'stroke'), false);
  assert.equal(handler.handles({ document, shape: shape.part('rect') }, 'fill'), false);
  const copy = shape.clone();
  for (const [attr, value] of [['fill', 'red'], ['label', '结束']]) {
    assert.ok(handler.handles(context, attr));
    handler.apply(context, attr, value);
  }
  assert.deepEqual(shape.entries(), []);
  assert.equal(shape.part('label').text, '结束');
  assert.equal(copy.part('label').text, '开始');
  assert.match(shape.part('rect').summary(), /fill=red$/);
  assert.match(copy.part('rect').summary(), /fill=#4a90d9$/);
  assert.equal(copy.canUngroup, false);
  copy.move(5, 10);
  assert.match(copy.part('rect').summary(), /x=125 y=110/);
  assert.match(copy.part('label').summary(), /x=145 y=145/);
});

test('box rejects bad arguments and requires both direct parts, even with nested boxes', () => {
  assert.throws(() => provider.create('b', []), /invalid parameters/);
  assert.throws(() => provider.create('b', ['1', '2', '-1', '1', 'x']), /non-negative/);
  assert.throws(() => provider.create('b', ['1', 'NaN', '2', '1', 'x']), /invalid number/);
  const outer = provider.create('outer', values);
  const inner = provider.create('inner', values);
  outer.insert(inner);
  const part = outer.part('label');
  outer.remove(part);
  inner.insert(part);
  assert.throws(() => outer.validate(), /requires text#outer-label/);
  assert.throws(() => provider.read({
    tag: 'g', id: 'b', text: '', attributes: { 'data-kind': 'box' }, children: [],
  }), /requires rect#b-rect/);
});
