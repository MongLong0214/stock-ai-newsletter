export const colors = ['#34d399', '#60a5fa', '#fbbf24', '#c4b5fd', '#fb7185']

export function LineKey({ index }: { index: number }) {
  return (
    <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-xs font-bold text-slate-950"
      aria-hidden style={{ backgroundColor: colors[index] }}>{index + 1}</span>
  )
}
