import { Journey } from "@/components/journey/journey";
import type { Viewport } from "next";

// ブラウザの枠の色を、夜の空に合わせる（昼に切り替えたときは journey.tsx が書き換える）
export const viewport: Viewport = { themeColor: "#12110f" };

export default function Home() {
  return <Journey />;
}
