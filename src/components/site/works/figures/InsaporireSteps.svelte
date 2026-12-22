<script lang="ts">
  import { alignSteps, diffSteps, splitSteps } from "../models/insaporire";
  import Figure from "./Figure.svelte";

  /** Insaporire：2 つのバージョンの手順を、変わっていない手順でそろえて並べる。計算はアプリと同じ（models/insaporire.ts） */
  const BEFORE = ["オートリーズ 30 分", "一次発酵 90 分", "成形して冷蔵で一晩", "250℃ で 35 分焼く"];
  const AFTER = ["オートリーズ 40 分", "一次発酵 150 分", "パンチを 2 回", "成形して冷蔵で一晩", "250℃ で 35 分焼く"].join("\n");

  let text = $state(AFTER);
  const rows = $derived(alignSteps(diffSteps(BEFORE, splitSteps(text))));
  const changed = $derived(rows.filter((row) => row.right?.changed).length);
  const lost = $derived(rows.filter((row) => row.left && !row.right).length);
</script>

{#snippet control()}
  <button
    type="button"
    class="text-[13px] text-sub underline underline-offset-4 disabled:invisible"
    disabled={text === AFTER}
    onclick={() => (text = AFTER)}>元に戻す</button
  >
{/snippet}

<Figure
  title="v4 の手順を書き換えてみる"
  note="手順を書き換えたり足したりすると、変わったところに色が付きます。"
  {control}
>
  <div class="grid gap-6 md:grid-cols-[1.5fr_1fr] md:gap-8">
    <table class="w-full table-fixed border-collapse self-start text-[13.5px] leading-snug">
      <thead>
        <tr class="border-b border-ink/75 text-left text-[12.5px] text-sub">
          <th scope="col" class="w-1/2 pb-2 font-normal"><b class="font-semibold text-ink">v3</b></th>
          <th scope="col" class="w-1/2 pb-2 pl-3 font-normal"><b class="font-semibold text-accent">v4</b></th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row, i (i)}
          <tr class="border-b border-ink/10 align-top">
            <td class="py-2 pr-2">{#if row.left}<span class="mr-1.5 tabular-nums text-sub">{row.left.index + 1}.</span>{row.left.text}{/if}</td>
            <td class={["py-2 pl-3 transition-colors duration-300", row.right?.changed && "bg-accent/[0.12] text-accent"]}
              >{#if row.right}<span class="mr-1.5 tabular-nums">{row.right.index + 1}.</span>{row.right.text}{/if}</td
            >
          </tr>
        {/each}
      </tbody>
    </table>
    <div>
      <label class="text-[12.5px] text-sub" for="insaporire-steps">v4 の手順（1 行に 1 つ）</label>
      <!-- 16px より小さいと、iPhone で入力欄を選んだときに画面が拡大される -->
      <textarea
        id="insaporire-steps"
        rows="6"
        spellcheck="false"
        bind:value={text}
        class="mt-2 block w-full resize-y border border-ink/25 bg-transparent px-3 py-2 text-[16px] leading-[1.75] focus:border-accent focus:outline-none md:text-[14px]"
      ></textarea>
      <p class="mt-2 text-[12.5px] text-sub" aria-live="polite">足した・書き換えた手順 {changed} ・ 無くした手順 {lost}</p>
    </div>
  </div>
</Figure>
