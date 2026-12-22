/** One row of RouterOS `/system/history`, as the command endpoint returns it (keys with underscores). */
export interface HistoryRow {
  [key: string]: string | undefined
  action?: string
  by?: string
  policy?: string
  time?: string
  redo?: string
  undo?: string
  trace?: string
  undoable?: string
  redoable?: string
  floating_undo?: string
}

export interface HistoryChange {
  key: string
  action: string            // "nat rule removed"
  by: string | null         // the RouterOS user
  policy: string | null
  at: Date | null           // null when RouterOS sent no time, or one that cannot be read
  time: string | null       // as RouterOS wrote it
  via: string | null        // winbox, ssh, api, ... from the trace
  from: string | null       // the address the change came from
  redo: string | null       // the command that was run
  undo: string | null       // the command that would take it back
  undoable: boolean
}

/**
 * How and from where a change was made, from a trace like
 * "tcp-msg(winbox):admin@172.27.29.94" or "ssh:admin@10.0.0.5". Anything else is kept whole as `via`.
 */
export function parseTrace(trace: string | null | undefined): { via: string | null; from: string | null } {
  const text = (trace ?? "").trim()
  if (!text) return { via: null, from: null }
  const match = /^(?:[\w-]+\(([\w-]+)\)|([\w-]+)):(?:[^@]*@)?(.+)$/.exec(text)
  if (!match) return { via: text, from: null }
  return { via: match[1] ?? match[2], from: match[3].trim() || null }
}

/** RouterOS writes "2026-12-22 14:07:34" in the router's own clock; read as local time. */
function parseTime(time: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(time ?? "")
  if (!match) return null
  const [, y, mo, d, h, mi, s] = match.map(Number)
  const at = new Date(y, mo - 1, d, h, mi, s)
  return Number.isNaN(at.getTime()) ? null : at
}

/** The rows as changes, newest first; rows with no readable time keep RouterOS's order, after the dated ones. */
export function historyChanges(rows: HistoryRow[]): HistoryChange[] {
  const changes = rows.map((row, index) => {
    const { via, from } = parseTrace(row.trace)
    return {
      key: row[".id"] ?? row.id ?? `${row.time ?? ""}-${index}`,
      action: (row.action ?? "").trim() || "change",
      by: row.by?.trim() || null,
      policy: row.policy?.trim() || null,
      at: parseTime(row.time),
      time: row.time ?? null,
      via, from,
      redo: row.redo?.trim() || null,
      undo: row.undo?.trim() || null,
      undoable: row.undoable === "true" || (row.undoable === undefined && Boolean(row.undo?.trim())),
      index,
    }
  })
  changes.sort((a, b) => {
    if (a.at && b.at) return b.at.getTime() - a.at.getTime() || a.index - b.index
    if (a.at || b.at) return a.at ? -1 : 1
    return a.index - b.index
  })
  return changes.map(({ index: _index, ...change }) => change)
}

/** Every word of the search is somewhere in the change: its action, user, source or commands. */
export function changeMatches(change: HistoryChange, search: string): boolean {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const text = [change.action, change.by, change.via, change.from, change.redo, change.undo, change.time].filter(Boolean).join(" ").toLowerCase()
  return words.every((word) => text.includes(word))
}

/** RouterOS wraps long commands with a trailing backslash and an indent; shown here on one line each. */
export function tidyCommand(command: string): string {
  return command.replace(/\\\s*\n\s*/g, "").trim()
}
