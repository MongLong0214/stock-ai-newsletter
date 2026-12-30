export function DetailLoading() {
  return (
    <main className="ta-main" aria-busy="true" aria-label="테마 정보 불러오는 중">
      <div className="ta-shell motion-safe:animate-pulse">
        <div className="h-11" />
        <div className="my-6 h-9 w-40 rounded-lg bg-slate-800" />
        <div className="ta-pending" />
        <div className="mt-10 h-56 rounded-2xl bg-slate-900/50" />
      </div>
    </main>
  )
}
