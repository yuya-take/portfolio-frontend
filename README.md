# Yuya Takemasa — Portfolio

Astro・Svelte・Tailwind CSS で作ったポートフォリオサイト。どのページも静的な HTML に書き出し、ブラウザで動かすのはトップページの画面とデモだけ（Svelte）です。

## 開発

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # 本番ビルド（dist/ に書き出す）
npm run preview  # 書き出したものを手元で開く
npm run check    # 型の確認（astro check と svelte-check）
npm run lint     # Biome
npx biome check --write src   # 整形と lint
```

Biome（1.9）は `.svelte` を読む途中で止まることがあるので、対象から外しています。`.svelte` の型と書き方は `npm run check` の svelte-check が見ます。

## 構成

```
src/
├─ pages/
│  ├─ index.astro            トップページ（components/journey を置くだけ）
│  ├─ latent / dew / insaporire / triply   各アプリのサポートページ（latent.astro など）とプライバシーポリシー（latent/privacy.astro など）
│  ├─ 404.astro              見つからないページ
│  └─ opengraph-image.png.ts 共有用の OG 画像（ビルド時に生成）
├─ layouts/Base.astro        <head> のメタデータ（題、説明、OG 画像、ファビコン）
├─ styles/globals.css        ベースのスタイル
├─ components/journey/       トップページ（星をめぐる画面）
│  ├─ Journey.svelte         文章と並び。入口、上空の欄、チケット、重ねて開く紙（デモとフォーム）
│  ├─ Sheet.svelte           重ねて開く紙（<dialog>）
│  ├─ journey.module.css     見た目。夜と昼の色もここ
│  ├─ engine.ts              動き。入口 → 上昇 → 上空 → 降下、スクロールと星の回転、航路・飛行機・印
│  ├─ shader.ts              星を描くシェーダー（WebGL2）
│  ├─ palette.ts             星の色（夜と昼）
│  └─ fonts/                 トップで使う欧文の Web フォント（ファイルとライセンス文、fonts.css）
├─ components/site/
│  ├─ ProjectVisual.svelte   案件ごとのデモの切り替え
│  └─ works/                 各案件のコンセプトデモと、共通の枠・切り替え・動き（motion.svelte.ts）
├─ components/doc/           サポートページとプライバシーポリシーの節と箇条書き
└─ lib/site.ts               掲載内容（プロフィール・経歴・案件・スキル）
public/                      ファビコン類
```

## トップページのしくみ

画面に固定した星の上に、文字を重ねています。

- 入口：名前と ENTER。押す（Enter キー、スクロール、上へのスワイプでも同じ）と、視点が上がって星の全体が見える
- 上空：スクロールすると星が回り、出発地 → 自己紹介 → 案件 → スキル → お問い合わせ の順に正面へ来る。飛行機が航路の上を進む
- 案件の島は、着くまで暗い影。着くと灯りがともる。訪れた島はブラウザ（localStorage の `journey-seen`）に覚える
- 案件のデモとお問い合わせフォームは、ボタンを押したときに紙を重ねて開く（`<dialog>`）。デモのコードはそのとき初めて読み込む
- 夜と昼は右上で切り替える（`journey-sky` に覚える）。OS のテーマには合わせない
- `/#contact` で来たときは、入口を飛ばしてフォームを開く。`/#about`・`/#projects`・`/#skills` も、その場所から始まる
- 「視差効果を減らす」が有効なときは、入口の飛行と上昇・降下の動きを省く。デモの中でも、位置・大きさ・回転の動きを止める（透明度の変化は残す）
- WebGL2 が使えないときは星を出さず、文字だけで同じ順に読める。JS が無効なときは、欄を上から順に並べる

## 内容を更新するとき

文章・案件・スキルは `src/lib/site.ts` にまとまっています。

- 案件を足す：`projects` に 1 件追加し、`components/site/works/` にデモを作って `ProjectVisual.svelte` に登録する。`code`（星の上で島を呼ぶ英大文字 3 字）も決める
- 島は 6 つまで：7 件目からは島を持たない（止まる場所と欄は増える）。増やすときは `Journey.svelte` の `ISLES`、`engine.ts` の `MAX_ISLES`、`shader.ts` の配列の長さ（`uIsle[6]` など 4 つ）を揃えて変える
- 案件の文章は 2 つだけ：`summary`（何のアプリかを 1 行）と `detail`（補足を 2 文まで）。続きはデモに任せる
- 案件の色：`projects[].accent` の 1 色だけ。デモの面は、この色を薄く混ぜた紙の色になる
- 公開しているページが無い案件は `link` を省く（ボタンを出さない）
- アプリをストアに出したら：`link` をストアの URL に替え、サポートページは `subLink` に移す（ボタンの横に小さく出る）。`status` も直す。ストアの URL は名前の部分を省かない（省くと、ブラウザでエラー画面になることがある）
- 全体の色と書体：`tailwind.config.ts`。和文は Web フォントを使わず、端末に入っている書体で表示します。トップページの欧文（名前、案件名、符号や数字）だけ、`components/journey/fonts/` に置いた Web フォントを読み込みます

## デザインの決まり

案件やページを足すときも、ここから外れないようにします。

- 色は `paper`（地）・`ink`（文字）・`sub`（補足の文字）・`line`（罫線）と、案件ごとの `accent` だけ。デモ、サポートページ、プライバシーポリシーはこの色を使う
- トップページの夜は、同じ紙と墨の色を逆に使う（地が墨、文字が紙）。案件の色は明るさだけ持ち上げる。昼は上の色のまま
- トップページでは、案内放送のような言い回しを使わない（旅の感じは、動きと画面の組み立てで出す）
- デモは `works/DemoFrame.svelte` に載せる。名前・操作・注記の位置と大きさが、どのデモでも同じになる。切り替えは `works/Segmented.svelte` を使う
- デモの動きは `works/motion.svelte.ts` の関数で付ける（時間・曲線・バネの値は、以前 framer-motion で書いていたときと同じ）
- 角は丸めない（ボタン、デモの面、切り替え、タグ）。丸いのは、点やつまみのような図形だけ
- 書体はゴシックが基本。明朝は、Latent のメモの文面にだけ使う

## メモ

- 各案件のデモは、アプリの考え方を再現したものです。中のデータ（メモの文面、配合、スコアなど）はサンプルです。
- Triply のプライバシーポリシー（`src/pages/triply/privacy.astro`）は、アプリが扱うデータと使っている外部サービスを実装に合わせて書いています。ログインの方法、保存先、外部サービス、写真の保存のしかたを変えたときは、ここも直します。
- yuya-claude-code のデモだけは実物に合わせています。pack の依存関係と中身の数は `works/ClaudeCodeVisual.svelte` の `PACKS` に書いてあるので、配布元の pack を変えたときはここも直します。表示されるコマンドはそのまま実行できます。
- お問い合わせは Google フォームの埋め込みです（`src/lib/site.ts` の `GOOGLE_FORM_URL`）。「フォームを開く」を押すまで読み込みません。サポートページからの `/#contact` で来たときは最初から開きます。
- 星の地形は、シェーダーの中の式で作った架空のものです。陸と島の位置は `engine.ts` の `LAND` と `Journey.svelte` の `ISLES` で決まります。
- OG 画像の URL は、Vercel 以外に置く場合 `SITE_URL` の設定が必要です（`astro.config.mjs`）。
- URL は `/dew` や `/dew/privacy` のように末尾のスラッシュを付けません。`dew.html` のように書き出し、Vercel の `cleanUrls`（`vercel.json`）で拡張子なしの URL に当てています。
