// The operator window's state (useOperator.ts), for the components under App.
import { createContext, type ReactNode, useContext } from "react";
import type { Operator } from "./useOperator.ts";

const OperatorContext = createContext<Operator | null>(null);

/** Gives the components under it `value`: what App's useOperator returned on this render. */
export function OperatorProvider({ value, children }: { value: Operator; children: ReactNode }) {
  return <OperatorContext.Provider value={value}>{children}</OperatorContext.Provider>;
}

/** The operator window's state, in a component under OperatorProvider (App provides it). */
export function useOperatorContext(): Operator {
  const op = useContext(OperatorContext);
  if (!op) throw new Error("useOperatorContext() is used outside OperatorProvider (see App.tsx)");
  return op;
}
