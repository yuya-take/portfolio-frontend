import type { Island } from "../kit";
import type { Vec3 } from "../math";
import { airport } from "./airport";
import { ballpark } from "./ballpark";
import { golf } from "./golf";
import { greenhouse } from "./greenhouse";
import { home } from "./home";
import { kitchen } from "./kitchen";
import { pond } from "./pond";
import { port } from "./port";
import { tower } from "./tower";
import { village } from "./village";

/** 島ごとに渡す値。数や濃さを、掲載内容と同じにするために使う */
export type PlaceData = { values?: number[]; labels?: string[] };

/** accent は案件の色（線形）。res は地面に塗る色の細かさ */
export type Builder = (accent: Vec3, res: number, data: PlaceData) => Island;

export const PLACES = {
  airport,
  ballpark,
  golf,
  greenhouse,
  home,
  kitchen,
  pond,
  port,
  tower,
  village,
} satisfies Record<string, Builder>;

export type PlaceId = keyof typeof PLACES;
