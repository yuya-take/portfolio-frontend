import { type Vec3, toLinear } from "./math";

// 島に使う色。夜の灯りと昼の光のどちらでも読めるように、紙と墨に寄せた色にしてある（値は線形）

export const hex = (h: string): Vec3 => {
  const at = (i: number) => toLinear(Number.parseInt(h.slice(i, i + 2), 16) / 255);
  return [at(1), at(3), at(5)];
};

/** 窓や電球の色。灯りがついていないときの明るさは、シェーダーが決める */
export const WARM: Vec3 = [1.0, 0.62, 0.27];
export const COOL: Vec3 = [1.0, 0.93, 0.78];

export const C = {
  sand: hex("#a39a84"),
  grass: hex("#6b6a55"),
  rock: hex("#8a8375"),
  path: hex("#b5aa94"),
  stone: hex("#a39c8c"),
  asphalt: hex("#6a665c"),
  wall: hex("#cfc7b6"),
  wall2: hex("#a89f8d"),
  roof: hex("#5f5a50"),
  roof2: hex("#78705f"),
  tile: hex("#865f49"),
  dark: hex("#3b3832"),
  wood: hex("#8b7a60"),
  steel: hex("#b9b3a6"),
  pine: hex("#4d5844"),
  leaf: hex("#6d7857"),
  leaf2: hex("#7f8560"),
  soil: hex("#5a4c3c"),
  white: hex("#efebe2"),
};
