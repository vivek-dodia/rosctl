/** Power for a tile: watts below a kilowatt, kilowatts above. */
export function formatWatts(watts: number | null | undefined): string {
  if (watts === null || watts === undefined) return "–"
  if (watts >= 1000) return `${(watts / 1000).toFixed(watts >= 10000 ? 1 : 2)} kW`
  return `${watts >= 100 ? Math.round(watts) : Math.round(watts * 10) / 10} W`
}
