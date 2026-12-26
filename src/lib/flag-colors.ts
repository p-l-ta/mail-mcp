// Mail.app flag colors. The color index (AppleScript `flag index`) is stored in
// bits 39-41 of `messages.flags` in the Envelope Index. The separate
// `flag_color` column lags behind Mail's writes and must not be used.
export const FLAG_COLORS = ["red", "orange", "yellow", "green", "blue", "purple", "gray"] as const;
export type FlagColor = (typeof FLAG_COLORS)[number];

/** Color name for a flag index, or null when out of range / unflagged. */
export function flagName(index: number | null | undefined): FlagColor | null {
  if (index == null) return null;
  return FLAG_COLORS[index] ?? null;
}

/** Accepts a color name ("Orange", "grey") or an index (0-6); returns the index or null. */
export function parseFlagColor(v: string | number): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v >= 0 && v < FLAG_COLORS.length ? v : null;
  const s = v.trim().toLowerCase().replace("grey", "gray");
  const i = (FLAG_COLORS as readonly string[]).indexOf(s);
  if (i >= 0) return i;
  return /^\d$/.test(s) ? parseFlagColor(Number(s)) : null;
}
