export type Selection = ReadonlySet<string>;

export function toggle(selection: Selection, id: string): Set<string> {
  const next = new Set(selection);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** Ajoute ou retire tout ce qui est entre deux photos, dans l'ordre affiché. */
export function selectRange(
  order: string[],
  base: Selection,
  fromId: string,
  toId: string,
  add: boolean,
): Set<string> {
  const to = order.indexOf(toId);
  const from = order.includes(fromId) ? order.indexOf(fromId) : to;
  const next = new Set(base);
  for (const id of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
    if (add) next.add(id);
    else next.delete(id);
  }
  return next;
}
