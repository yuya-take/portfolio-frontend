import { profile } from "@/lib/site";
import { ImageResponse } from "next/og";

export const alt = `${profile.name} | ${profile.role}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const SKY = "#12110f";
const PAPER = "#efebe2";
const LIGHT = "#ffd08a";

// トップの星に合わせた絵：陸と島、町の灯り、島から島へ飛ぶ航路
const lamps = [
  [196, 150],
  [214, 176],
  [178, 204],
  [226, 232],
  [204, 262],
  [246, 286],
  [330, 318],
  [346, 338],
  [112, 300],
];

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: 64,
        background: SKY,
        color: PAPER,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%" }}>
        <div style={{ display: "flex", fontSize: 30, color: "#a8a195" }}>{profile.role}</div>
        <div style={{ display: "flex", fontSize: 76, letterSpacing: "-0.02em" }}>{profile.name}</div>
      </div>
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: 画像として書き出される装飾 */}
      <svg width="470" height="470" viewBox="0 0 470 470" fill="none">
        <circle cx="235" cy="235" r="222" fill="#151412" stroke={PAPER} strokeOpacity="0.4" strokeWidth="1.5" />
        <ellipse cx="235" cy="235" rx="222" ry="74" stroke={PAPER} strokeOpacity="0.09" />
        <ellipse cx="235" cy="235" rx="222" ry="158" stroke={PAPER} strokeOpacity="0.09" />
        <ellipse cx="235" cy="235" rx="80" ry="222" stroke={PAPER} strokeOpacity="0.09" />
        <ellipse cx="235" cy="235" rx="164" ry="222" stroke={PAPER} strokeOpacity="0.09" />
        {/* 出発地の陸 */}
        <path
          d="M176 98c26-14 60-8 70 14 8 18-10 34-2 54 8 22 34 30 36 58 2 26-22 38-16 62 4 18 24 30 14 50-10 18-38 16-50-2-10-16 2-32-10-50-12-20-40-22-48-48-8-24 12-40 8-62-4-24-28-44-2-76z"
          fill="#2c2923"
          stroke={PAPER}
          strokeOpacity="0.8"
          strokeWidth="1.5"
        />
        {/* 案件の島 */}
        <path
          d="M318 292c16-8 38-2 44 14 6 16-4 34-22 38-18 4-36-6-38-24-2-12 4-22 16-28z"
          fill="#2c2923"
          stroke={PAPER}
          strokeOpacity="0.8"
          strokeWidth="1.5"
        />
        <path
          d="M92 276c12-8 30-4 36 8 6 12 0 28-14 32-14 4-28-4-30-18-2-8 2-16 8-22z"
          fill="#2c2923"
          stroke={PAPER}
          strokeOpacity="0.8"
          strokeWidth="1.5"
        />
        {lamps.map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.2" fill={LIGHT} />
        ))}
        {/* 航路と飛行機 */}
        <path d="M214 176C262 150 318 210 336 316" stroke={PAPER} strokeOpacity="0.75" strokeWidth="1.5" />
        <path
          d="M336 316C300 372 170 372 110 302"
          stroke={PAPER}
          strokeOpacity="0.5"
          strokeWidth="1.5"
          strokeDasharray="2 7"
        />
        <g transform="translate(296 226) rotate(58) scale(1.5)">
          <path
            d="M11.5 0 L3.5 -1.7 L-2 -9.5 L-4.8 -9.5 L-2.2 -1.6 L-7.6 -1.3 L-9.6 -4.2 L-11.4 -4.2 L-10.2 0 L-11.4 4.2 L-9.6 4.2 L-7.6 1.3 L-2.2 1.6 L-4.8 9.5 L-2 9.5 L3.5 1.7 Z"
            fill={PAPER}
            stroke={SKY}
            strokeWidth="1.6"
          />
        </g>
      </svg>
    </div>,
    size,
  );
}
