import java from 'highlight.js/lib/languages/java'
import xml from 'highlight.js/lib/languages/xml'
import { memo } from 'react'
import Markdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import 'katex/dist/katex.min.css'

/** Text der Lerninhalte: Markdown mit Formeln und Code. HTML darin wird nicht ausgeführt. */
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
          table: ({ children }) => (
            <div className="tabelle">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {children}
      </Markdown>
    </div>
  )
})
