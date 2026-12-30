'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function ComparisonDialog({ title, onCancel, children }: {
  title: string
  onCancel: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const label = useId()

  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog ref={ref} className="tc-dialog" aria-labelledby={label} onCancel={onCancel}
      onClick={e => { if (e.target === e.currentTarget) onCancel() }}>
      <div className="tc-sheet">
        <header className="flex items-center justify-between gap-4">
          <h2 id={label} className="text-xl font-bold text-white">{title}</h2>
          <button type="button" aria-label="닫기" className="tc-icon -mr-2" onClick={onCancel}><X size={22} aria-hidden /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
