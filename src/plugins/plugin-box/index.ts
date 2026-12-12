import type {
  AttributeContext, AttributeHandler, Plugin, PluginContext,
  ShapeProvider, SvgElement, TreeDecorator, TreeRow,
} from '../../public.ts';
import { Box } from './Box.ts';

export class BoxProvider implements ShapeProvider {
  readonly name = 'box';
  readonly svgTag = 'g';
  readonly svgKind = 'box';

  create(id: string, values: readonly string[]): Box {
    return Box.create(id, values);
  }

  read(element: SvgElement): Box {
    const box = new Box(element.id);
    for (const [key, value] of Object.entries(element.attributes)) {
      if (key !== 'id' && key !== 'data-kind') box.set(key, value);
    }
    box.appendText(element.text);
    for (const child of element.children) box.insert(child);
    box.validate();
    return box;
  }
}

export class BoxAttributes implements AttributeHandler {
  readonly name = 'box-attributes';

  handles({ shape }: AttributeContext, attr: string): boolean {
    return shape instanceof Box && (attr === 'fill' || attr === 'label');
  }

  apply({ shape }: AttributeContext, attr: string, value: string): void {
    if (!(shape instanceof Box)) throw new Error('expected a box');
    if (attr === 'fill') shape.part('rect').set('fill', value);
    else if (attr === 'label') shape.part('label').set('text', value);
    else throw new Error('unknown box attribute: ' + attr);
  }
}

export class BoxTypeLabel implements TreeDecorator {
  readonly name = 'box-type-label';
  decorate({ shape }: TreeRow): string { return shape instanceof Box ? '(box)' : ''; }
}

export default class BoxPlugin implements Plugin {
  activate(context: PluginContext): void {
    context.registerShape(new BoxProvider());
    context.registerAttribute(new BoxAttributes());
    context.registerDecorator(new BoxTypeLabel());
  }
}
