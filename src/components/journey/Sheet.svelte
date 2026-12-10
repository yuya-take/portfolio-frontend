<script lang="ts">
  import type { Snippet } from "svelte";
  import { onMount } from "svelte";
  import s from "./journey.module.css";

  /** 星の上に重ねて開く紙。案件のデモと、お問い合わせフォームを載せる */
  let {
    title,
    accent,
    onClose,
    children,
  }: {
    title: string;
    accent?: string;
    onClose: () => void;
    children: Snippet;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  const titleId = $props.id();

  onMount(() => {
    if (dialog && !dialog.open) dialog.showModal();
  });
</script>

<!-- 紙の外（幕）を押したら閉じる。キーボードでは Esc で閉じられる -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  class={s.sheet}
  aria-labelledby={titleId}
  style:--accent={accent}
  onclose={onClose}
  onclick={(event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  }}
>
  <div class={s.sheetHead}>
    <h2 id={titleId}>{title}</h2>
    <button type="button" onclick={() => dialog?.close()}>閉じる</button>
  </div>
  <div class={s.sheetBody}>{@render children()}</div>
</dialog>
