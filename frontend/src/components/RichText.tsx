import type { ReactNode } from 'react'

/**
 * Renders admin-entered plain text safely (no HTML is ever interpreted):
 * blank line = new paragraph, lines starting with "- " = bullet list.
 */
export default function RichText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean)
  const out: ReactNode[] = []
  blocks.forEach((block, i) => {
    const lines = block.split('\n')
    if (lines.every((l) => l.trim().startsWith('- '))) {
      out.push(<ul key={i}>{lines.map((l, j) => <li key={j}>{l.trim().slice(2)}</li>)}</ul>)
    } else {
      out.push(<p key={i}>{lines.map((l, j) => <span key={j}>{j > 0 && <br />}{l}</span>)}</p>)
    }
  })
  return <div className="prose">{out}</div>
}
