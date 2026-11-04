import type { Ref, RefObject } from "react";

/** One callback ref that sets several: a component's own ref and the one its caller passed. */
export function mergeRefs<T>(...refs: (Ref<T> | undefined)[]) {
  return (node: T | null) => {
    for (const r of refs) {
      if (typeof r === "function") r(node);
      else if (r) (r as RefObject<T | null>).current = node;
    }
  };
}
