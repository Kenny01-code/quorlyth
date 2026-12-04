import { Fragment, type ReactNode } from 'react'

type ChartDatum = { label: string; value: number }
type ChartSpec = { title?: string; type?: string; chartType?: string; data?: Array<Record<string, unknown>>; series?: Array<{ dataKey?: string; label?: string }> }

function safeHref(value: string) {
  try {
    const url = new URL(value, window.location.origin)
    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function inlineMarkdown(value: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
  return value.split(tokenPattern).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('~~') && part.endsWith('~~')) return <del key={index}>{part.slice(2, -2)}</del>
    if (part.startsWith('*') && part.endsWith('*')) return <em key={index}>{part.slice(1, -1)}</em>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (link) {
      const href = safeHref(link[2].trim())
      return href
        ? <a key={index} href={href} target="_blank" rel="noopener noreferrer">{link[1]}</a>
        : <span key={index}>{link[1]}</span>
    }
    return <Fragment key={index}>{part}</Fragment>
  })
}

function cells(line: string) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim())
}

function isTableDivider(line: string) {
  return /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
}

function chartData(spec: ChartSpec): ChartDatum[] {
  const rows = Array.isArray(spec.data) ? spec.data : []
  if (!rows.length) return []
  const xKey = String(rows[0].label !== undefined ? 'label' : spec.chartType === 'bar' || spec.chartType === 'line' ? 'x' : 'label')
  const yKey = String(rows[0].value !== undefined ? 'value' : spec.series?.[0]?.dataKey || 'y')
  return rows.slice(0, 12).map(row => ({
    label: String(row[xKey] ?? 'Item').slice(0, 48),
    value: Number(row[yKey]),
  })).filter(row => Number.isFinite(row.value))
}

function ChartBlock({ spec }: { spec: ChartSpec }) {
  const data = chartData(spec)
  if (!data.length) return <pre className="qbot-code-block"><code>{JSON.stringify(spec, null, 2)}</code></pre>
  const maximum = Math.max(1, ...data.map(item => Math.max(0, item.value)))
  return <section className="qbot-inline-chart" aria-label={spec.title || 'Chart'}>
    {spec.title && <h4>{spec.title}</h4>}
    <div className="qbot-inline-chart__bars">
      {data.map((item, index) => <div className="qbot-inline-chart__row" key={item.label + ':' + index}>
        <span className="qbot-inline-chart__label" title={item.label}>{item.label}</span>
        <span className="qbot-inline-chart__track"><i style={{ width: Math.max(0, item.value) / maximum * 100 + '%' }} /></span>
        <strong>{item.value.toLocaleString()}</strong>
      </div>)}
    </div>
  </section>
}

function renderCodeBlock(language: string, source: string, key: number): ReactNode {
  if (language === 'quorlyth-chart' || language === 'chart') {
    try { return <ChartBlock key={key} spec={JSON.parse(source) as ChartSpec} /> }
    catch { return <pre key={key} className="qbot-code-block"><code>{source}</code></pre> }
  }
  return <pre key={key} className="qbot-code-block"><div>{language || 'Code'}</div><code>{source}</code></pre>
}

function isBlockStart(line: string) {
  return /^\s*(#{1,3}\s|>\s|[-*]\s|\d+\.\s|```)/.test(line)
}

export function BotMessageContent({ content }: { content: string }) {
  const lines = String(content || '').replace(/\r\n?/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) { index++; continue }

    const fence = line.match(/^\s*```([\w-]*)\s*$/)
    if (fence) {
      const language = fence[1].toLowerCase()
      const code: string[] = []
      index++
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) code.push(lines[index++])
      if (index < lines.length) index++
      blocks.push(renderCodeBlock(language, code.join('\n'), blocks.length))
      continue
    }

    if (index + 1 < lines.length && line.includes('|') && isTableDivider(lines[index + 1])) {
      const headers = cells(line)
      const alignments = cells(lines[index + 1]).map(cell => cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : 'left')
      index += 2
      const rows: string[][] = []
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) rows.push(cells(lines[index++]))
      blocks.push(<div className="qbot-table-wrap" key={blocks.length}><table className="qbot-message-table">
        <thead><tr>{headers.map((header, cellIndex) => <th key={cellIndex} style={{ textAlign: (alignments[cellIndex] || 'left') as any }}>{inlineMarkdown(header)}</th>)}</tr></thead>
        <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{headers.map((_, cellIndex) => <td key={cellIndex} style={{ textAlign: (alignments[cellIndex] || 'left') as any }}>{inlineMarkdown(row[cellIndex] || '')}</td>)}</tr>)}</tbody>
      </table></div>)
      continue
    }

    const heading = line.match(/^\s*(#{1,3})\s+(.*)$/)
    if (heading) {
      const level = heading[1].length
      const text = inlineMarkdown(heading[2])
      blocks.push(level === 1 ? <h2 key={blocks.length}>{text}</h2> : level === 2 ? <h3 key={blocks.length}>{text}</h3> : <h4 key={blocks.length}>{text}</h4>)
      index++
      continue
    }

    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = []
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ''))
      blocks.push(<blockquote key={blocks.length}>{quote.map((item, part) => <p key={part}>{inlineMarkdown(item)}</p>)}</blockquote>)
      continue
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) items.push(lines[index++].replace(/^\s*[-*]\s+/, ''))
      blocks.push(<ul key={blocks.length}>{items.map((item, part) => <li key={part}>{inlineMarkdown(item)}</li>)}</ul>)
      continue
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) items.push(lines[index++].replace(/^\s*\d+\.\s+/, ''))
      blocks.push(<ol key={blocks.length}>{items.map((item, part) => <li key={part}>{inlineMarkdown(item)}</li>)}</ol>)
      continue
    }

    const paragraph = [line]
    index++
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index]) && !(index + 1 < lines.length && lines[index].includes('|') && isTableDivider(lines[index + 1]))) {
      paragraph.push(lines[index++])
    }
    blocks.push(<p key={blocks.length}>{inlineMarkdown(paragraph.join('\n'))}</p>)
  }

  return <div className="qbot-message-content">{blocks}</div>
}
