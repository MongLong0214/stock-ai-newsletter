export const colors = ['#6ee7b7', '#7dd3fc', '#c4b5fd', '#fcd34d', '#fda4af']
export const patterns = ['', '7 4', '3 3', '11 3 3 3', '5 3 1 3']

export function LineKey({ index }: { index: number }) {
  return (
    <svg className="shrink-0" width="14" height="14" viewBox="0 0 14 14" fill={colors[index]} aria-hidden>
      {index === 0 ? <circle cx="7" cy="7" r="5" /> : index === 1 ? <rect x="2" y="2" width="10" height="10" rx="2" />
        : index === 2 ? <path d="M7 1 13 7 7 13 1 7Z" /> : index === 3 ? <path d="M7 1 13 12H1Z" />
          : <path d="M5 1h4v4h4v4H9v4H5V9H1V5h4Z" />}
    </svg>
  )
}
