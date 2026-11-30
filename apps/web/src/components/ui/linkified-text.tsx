import * as React from 'react'

const URL_PATTERN = /(https?:\/\/[^\s<>"']+)/g
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/

interface LinkifiedTextProps {
  text: string
  className?: string
}

/**
 * Renders plain text and turns http(s) URLs into links that open in a new tab.
 * Everything is rendered through React text nodes, so no HTML from the text is
 * ever interpreted. Line breaks are preserved.
 */
export function LinkifiedText({ text, className }: LinkifiedTextProps) {
  const parts = text.split(URL_PATTERN)

  return (
    <span className={`whitespace-pre-wrap break-words ${className ?? ''}`}>
      {parts.map((part, index) => {
        // split() with a capture group puts the matched URLs at the odd indexes.
        if (index % 2 === 0) {
          return <React.Fragment key={index}>{part}</React.Fragment>
        }

        const trailing = part.match(TRAILING_PUNCTUATION)?.[0] ?? ''
        const url = trailing ? part.slice(0, -trailing.length) : part

        return (
          <React.Fragment key={index}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 dark:text-blue-400 underline hover:opacity-80"
              onClick={(event) => event.stopPropagation()}
            >
              {url}
            </a>
            {trailing}
          </React.Fragment>
        )
      })}
    </span>
  )
}
