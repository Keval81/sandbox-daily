/** The globe is drawn in the same flat inks as the story illustrations:
 *  slate sea, ochre and olive land, paper ice, black keyline. */

export type Rgb = readonly [number, number, number];
export type TexelKind = "sea" | "ice" | "forest" | "desert";

export const INK = {
  sea: [72, 106, 108],
  seaShadow: [52, 80, 84],
  ice: [241, 231, 206],
  iceShadow: [205, 194, 168],
  forest: [122, 141, 92],
  forestShadow: [88, 108, 70],
  desert: [219, 183, 119],
  desertShadow: [181, 136, 78],
  keyline: [20, 17, 15],
  cloud: [244, 236, 216],
} as const satisfies Record<string, Rgb>;

export const classifyTexel = (r: number, g: number, b: number): TexelKind => {
  const lo = Math.min(r, g, b);
  if (lo > 165 && Math.max(r, g, b) - lo < 45) return "ice";
  if (b > r + 10 && b >= g - 6) return "sea";
  if (g > r + 4 && g > b) return "forest";
  return "desert";
};

export const inkTone = (kind: TexelKind, shadow: boolean): Rgb => {
  if (kind === "sea") return shadow ? INK.seaShadow : INK.sea;
  if (kind === "ice") return shadow ? INK.iceShadow : INK.ice;
  if (kind === "forest") return shadow ? INK.forestShadow : INK.forest;
  return shadow ? INK.desertShadow : INK.desert;
};
