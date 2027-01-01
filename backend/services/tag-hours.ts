/** Add each tagged location's hours to that location and every ancestor. */
export function aggregateTagHours(rawTagHours: ReadonlyMap<string, number>): Map<string, number> {
  const aggregatedHours = new Map<string, number>();
  for (const [label, hours] of rawTagHours) {
    const parts = label.split(':').map(part => part.trim());
    for (let depth = 1; depth <= parts.length; depth++) {
      const path = parts.slice(0, depth).join(':');
      aggregatedHours.set(path, (aggregatedHours.get(path) ?? 0) + hours);
    }
  }
  return aggregatedHours;
}
