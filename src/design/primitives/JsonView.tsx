import { memo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface JsonViewProps {
  value: unknown
  /** Nodes deeper than this start collapsed. */
  defaultExpandDepth?: number
  className?: string
  /** Optional root label. */
  name?: string
}

const MAX_STRING = 600

/** Collapsible, syntax-colored JSON tree. Strings that look like JSON are not re-parsed. */
export function JsonView({ value, defaultExpandDepth = 2, className, name }: JsonViewProps) {
  return (
    <div
      className={cn('font-mono text-[12px] leading-[1.65]', className)}
      role="tree"
      aria-label={name ?? 'JSON'}
    >
      <JsonNode value={value} depth={0} expandDepth={defaultExpandDepth} name={name} last />
    </div>
  )
}

interface NodeProps {
  value: unknown
  depth: number
  expandDepth: number
  name?: string
  last?: boolean
}

const JsonNode = memo(function JsonNode({ value, depth, expandDepth, name, last }: NodeProps) {
  const isObj = value !== null && typeof value === 'object'
  const [open, setOpen] = useState(depth < expandDepth)
  const comma = last ? '' : ','
  const key =
    name !== undefined ? (
      <>
        <span className="text-kind-user">{JSON.stringify(name)}</span>
        <span className="text-subtle">: </span>
      </>
    ) : null

  if (!isObj) {
    return (
      <div
        role="treeitem"
        aria-selected={false}
        style={{ paddingLeft: depth ? 14 : 0 }}
        className="break-words whitespace-pre-wrap"
      >
        {key}
        <Primitive value={value} />
        <span className="text-subtle">{comma}</span>
      </div>
    )
  }

  const isArray = Array.isArray(value)
  const entries = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as object)
  const [openB, closeB] = isArray ? ['[', ']'] : ['{', '}']

  if (entries.length === 0) {
    return (
      <div role="treeitem" aria-selected={false} style={{ paddingLeft: depth ? 14 : 0 }}>
        {key}
        <span className="text-subtle">
          {openB}
          {closeB}
          {comma}
        </span>
      </div>
    )
  }

  return (
    <div
      role="treeitem"
      aria-expanded={open}
      aria-selected={false}
      style={{ paddingLeft: depth ? 14 : 0 }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="group -ml-4 inline-flex cursor-pointer items-center rounded text-left focus-ring"
        aria-label={open ? 'Collapse' : 'Expand'}
      >
        <ChevronRight
          className={cn(
            'size-3.5 text-subtle transition-transform group-hover:text-fg',
            open && 'rotate-90',
          )}
        />
        <span>
          {key}
          <span className="text-subtle">{openB}</span>
          {!open && (
            <span className="mx-1 rounded bg-surface-2 px-1 text-[11px] text-subtle">
              {entries.length}{' '}
              {isArray
                ? entries.length === 1
                  ? 'item'
                  : 'items'
                : entries.length === 1
                  ? 'key'
                  : 'keys'}
            </span>
          )}
          {!open && (
            <span className="text-subtle">
              {closeB}
              {comma}
            </span>
          )}
        </span>
      </button>
      {open && (
        <>
          <div role="group" className="border-l border-line">
            {entries.map(([k, v], i) => (
              <JsonNode
                key={k}
                name={isArray ? undefined : k}
                value={v}
                depth={depth + 1}
                expandDepth={expandDepth}
                last={i === entries.length - 1}
              />
            ))}
          </div>
          <span className="text-subtle">
            {closeB}
            {comma}
          </span>
        </>
      )}
    </div>
  )
})

function Primitive({ value }: { value: unknown }) {
  const [full, setFull] = useState(false)
  if (typeof value === 'string') {
    const long = value.length > MAX_STRING
    const shown = long && !full ? `${value.slice(0, MAX_STRING)}…` : value
    return (
      <>
        <span className="text-kind-tool_result">{JSON.stringify(shown)}</span>
        {long && (
          <button
            type="button"
            onClick={() => setFull((f) => !f)}
            className="ml-1 cursor-pointer text-[11px] text-accent hover:underline"
          >
            {full ? 'less' : `+${value.length - MAX_STRING} chars`}
          </button>
        )}
      </>
    )
  }
  if (typeof value === 'number') return <span className="text-kind-tool_call">{String(value)}</span>
  if (typeof value === 'boolean') return <span className="text-kind-thinking">{String(value)}</span>
  if (value === null || value === undefined) return <span className="text-subtle italic">null</span>
  return <span>{String(value)}</span>
}
