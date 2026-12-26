// Mail.app flag colors. The Envelope Index `messages.flag_color` column equals
// the AppleScript `flag index` of a message (verified against live data).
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
