/**
 * Categorical colors for mortgage tracks, in fixed order (track 1 is always
 * the first slot). Validated as an adjacent-pair palette on the light
 * surface with the dataviz palette validator: chroma, CVD separation,
 * normal-vision floor and 3:1 contrast all pass. Slot 1 is a slightly more
 * saturated sibling of the brand teal so it clears the chroma floor.
 */
export const TRACK_COLORS = [
  "#00897b", "#b8862e", "#2a78d6", "#e34948", "#6250d6",
  // Tracks 6-8 (orange, pink, green), chosen so every adjacent pair still
  // passes the validator. With eight hues not every pair can be told apart
  // by color alone, so tracks are always labeled by number and name too.
  "#e8702a", "#d6458f", "#4c9a2a",
] as const;
