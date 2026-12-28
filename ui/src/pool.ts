import type { LineSegments, Mesh, Object3D } from 'three';

/** Objetos que se reutilizan de un fotograma a otro: crear y borrar mallas sin parar da tirones. */
export interface Pool<T> {
  begin(): void;
  nextItem(): T;
  finish(): void;
}

export function createPool<T extends Mesh | LineSegments>(create: () => T, parent: Object3D): Pool<T> {
  const objects: T[] = [];
  let used = 0;
  return {
    begin: () => void (used = 0),
    nextItem() {
      let object = objects[used];
      if (!object) {
        objects.push((object = create()));
        parent.add(object);
      }
      object.visible = true;
      used++;
      return object;
    },
    finish() {
      for (let i = used; i < objects.length; i++) objects[i]!.visible = false;
    },
  };
}
