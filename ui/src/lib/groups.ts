// Objects that belong together. Those of one group have the same `group` number.

import type { Label, LabelObject } from './label';

/** The objects by what acts as one: a whole group, or an object by itself. */
export function units(objects: LabelObject[]): LabelObject[][] {
  const groups = new Map<number, LabelObject[]>();
  const all: LabelObject[][] = [];
  for (const object of objects) {
    const group = object.group === undefined ? undefined : groups.get(object.group);
    if (group) {
      group.push(object);
      continue;
    }
    const unit = [object];
    all.push(unit);
    if (object.group !== undefined) groups.set(object.group, unit);
  }
  return all;
}

/** The ids of the object and of all others in its group. */
export function withGroup(label: Label, id: number): number[] {
  const unit = units(label.objects).find((objects) => objects.some((object) => object.id === id));
  return unit?.map((object) => object.id) ?? [];
}

/** The smallest number that no group of these objects has. */
export function freeGroup(objects: LabelObject[]): number {
  const taken = new Set(objects.map((object) => object.group));
  let group = 1;
  while (taken.has(group)) group += 1;
  return group;
}

/** An object that is alone in its group, as the others were deleted, has none. */
export function dropSingleGroups(label: Label): void {
  for (const [object, ...others] of units(label.objects)) {
    if (others.length === 0 && object.group !== undefined) delete object.group;
  }
}
