import { Container, Shape } from '../../public.ts';

// ShapeProvider.create has no factory argument. These parts only need the public Shape contract.
class BoxRect extends Shape {
  readonly tag = 'rect';
  protected readonly geometry = ['x', 'y', 'width', 'height'];
  protected readonly xKeys = ['x'];
  protected readonly yKeys = ['y'];
  clone(): BoxRect { return this.copyTo(new BoxRect(this.id)); }
}

class BoxText extends Shape {
  readonly tag = 'text';
  protected readonly geometry = ['x', 'y'];
  protected readonly xKeys = ['x'];
  protected readonly yKeys = ['y'];
  private content = '';
  override get text(): string { return this.content; }
  override set(attr: string, value: string): void {
    if (attr === 'text') this.content = value;
    else super.set(attr, value);
  }
  override details(): string { return `${super.details()}\n  text=${JSON.stringify(this.text)}`; }
  clone(): BoxText {
    const copy = this.copyTo(new BoxText(this.id));
    copy.content = this.content;
    return copy;
  }
}

export class Box extends Container {
  readonly tag = 'g';
  override get canUngroup(): boolean { return false; }
  override get label(): string { return 'box#' + this.id; }
  override summary(): string { return ('g#' + this.id + ' ' + this.details()).trimEnd(); }
  clone(): Box { return this.copyChildrenTo(new Box(this.id)); }

  static create(id: string, values: readonly string[]): Box {
    if (values.length !== 5) throw new Error('invalid parameters for box');
    const [x, y, width, height, title] = values;
    const rect = new BoxRect(id + '-rect');
    rect.set('x', x);
    rect.set('y', y);
    rect.set('width', width);
    rect.set('height', height);
    rect.set('fill', '#4a90d9');
    const text = new BoxText(id + '-label');
    text.set('x', String(Number(x) + 20));
    text.set('y', String(Number(y) + Number(height) / 2 + 5));
    text.set('text', title);
    const box = new Box(id);
    box.insert(rect);
    box.insert(text);
    return box;
  }

  part(suffix: 'rect' | 'label'): Shape {
    const id = this.id + '-' + suffix;
    const tag = suffix === 'rect' ? 'rect' : 'text';
    const part = this.children.find(child => child.id === id);
    if (!part || part.tag !== tag || part instanceof Container) {
      throw new Error(`box ${this.id} requires ${tag}#${id} as a direct child`);
    }
    return part;
  }

  override validate(): void {
    this.part('rect');
    this.part('label');
  }

  override serializationEntries(): [string, string][] {
    return [...super.serializationEntries(), ['data-kind', 'box']];
  }
}
