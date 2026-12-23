import type { Play } from "../live";
import type { PlaceId } from "../places";
import { airport } from "./airport";
import { ballpark } from "./ballpark";
import { golf } from "./golf";
import { greenhouse } from "./greenhouse";
import { home } from "./home";
import { kitchen } from "./kitchen";
import { pond } from "./pond";
import { port } from "./port";
import { tower } from "./tower";

/** 島を組み立てるときに残した、位置や高さの控え（kit.ts の Island.marks） */
export type Marks = Record<string, number[]>;

/** 島ごとの動きと、動きを減らす設定のときに見せる場面（秒） */
const SCENES: Partial<Record<PlaceId, [scene: (marks: Marks) => Play, still: number]>> = {
  airport: [airport, 3.4],
  ballpark: [ballpark, 4.9],
  golf: [golf, 5],
  greenhouse: [greenhouse, 3],
  pond: [pond, 3],
  kitchen: [kitchen, 5],
  port: [port, 6],
  home: [home, 0],
  tower: [tower, 8],
};

/** 島の上で動くものを、毎フレーム並べる関数。reduced なら、決めた場面で止めておく */
export function playOf(place: PlaceId, marks: Marks, reduced: boolean): Play | null {
  const found = SCENES[place];
  if (!found) return null;
  const [scene, still] = found;
  const play = scene(marks);
  return reduced ? (stage, _t, clock) => play(stage, still, clock) : play;
}
