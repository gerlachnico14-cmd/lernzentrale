import java from 'highlight.js/lib/languages/java'
import xml from 'highlight.js/lib/languages/xml'
import type { Element, ElementContent } from 'hast'
import { memo } from 'react'
import Markdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import 'katex/dist/katex.min.css'
import { formelnAbsetzen } from '../daten/formel'
import { Graph } from './Graph'

const KASTEN = ['merke', 'beispiel', 'achtung', 'tipp']

/** Ein Zitatblock, der mit **Merke:** oder **Beispiel:** beginnt, wird zum farbigen Kasten. */
function kasten(node: Element | undefined): string | undefined {
  const inhalt = (n: ElementContent | undefined): string => (n?.type === 'text' ? n.value : n?.type === 'element' ? inhalt(n.children[0]) : '')
  const absatz = node?.children.find((n): n is Element => n.type === 'element')
  const anfang = absatz?.children[0]
  if (anfang?.type !== 'element' || anfang.tagName !== 'strong') return undefined
  const wort = inhalt(anfang).toLowerCase().match(/^[a-zäöüß]+/)?.[0]
  return KASTEN.find((k) => k === wort)
}

/** Text der Lerninhalte: Markdown mit Formeln, Code und Graphen. HTML darin wird nicht ausgeführt. */
export const Text = memo(function Text({ children }: { children: string }) {
  return (
    <div className="text">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { languages: { java, xml } }]]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          pre: ({ node, children }) => {
            const code = node?.children[0]
            if (code?.type === 'element' && String(code.properties.className).includes('language-graph')) {
              const inhalt = code.children[0]
              return <Graph text={inhalt?.type === 'text' ? inhalt.value : ''} />
            }
            return <pre>{children}</pre>
          },
          blockquote: ({ node, children }) => <blockquote className={kasten(node)}>{children}</blockquote>,
          table: ({ children }) => (
            <div className="tabelle">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {formelnAbsetzen(children)}
      </Markdown>
    </div>
  )
})
