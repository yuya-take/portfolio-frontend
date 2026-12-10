<script lang="ts" generics="T extends string">
  import { SMALL, cn } from "./shared";

  /** 選択肢が横に並ぶ切り替え */
  let {
    options,
    value,
    onChange,
    label,
  }: {
    options: readonly T[];
    value: T;
    onChange: (value: T) => void;
    label: string;
  } = $props();
</script>

<fieldset class="flex min-w-0 items-center border border-ink/20">
  <legend class="sr-only">{label}</legend>
  {#each options as option (option)}
    <button
      type="button"
      aria-pressed={option === value}
      onclick={() => onChange(option)}
      class={cn(
        SMALL,
        "px-3 py-2 leading-none transition-colors duration-300",
        option === value ? "bg-ink text-white" : "text-sub hover:text-ink",
      )}
    >{option}</button>
  {/each}
</fieldset>
