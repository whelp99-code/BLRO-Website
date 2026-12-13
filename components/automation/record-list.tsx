import type { ReactNode } from "react"

export function RecordList({ caption, children }: { readonly caption: string; readonly children: ReactNode }) {
  return (
    <div className="ops-table-wrap">
      <table className="ops-table">
        <caption>{caption}</caption>
        {children}
      </table>
    </div>
  )
}

export function EmptyRow({ cols, children }: { readonly cols: number; readonly children: string }) {
  return (
    <tr>
      <td colSpan={cols}>{children}</td>
    </tr>
  )
}
