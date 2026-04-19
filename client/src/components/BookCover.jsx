import { useMemo, useRef, useState } from 'react'
import { coverSrc, fallbackCover } from '../lib/covers.js'
import { openLibraryCoverUrl } from '../lib/isbn.js'

function CoverImg({ primarySrc, title, isbn, className, alt }) {
  const tierRef = useRef('primary')
  const [src, setSrc] = useState(primarySrc)

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      data-fallback-title={title}
      onError={() => {
        setSrc((prev) => {
          const fb = fallbackCover(title)
          if (prev === fb) return prev
          if (tierRef.current === 'primary') {
            const ol = openLibraryCoverUrl(isbn)
            if (ol && ol !== prev) {
              tierRef.current = 'openlibrary'
              return ol
            }
          }
          tierRef.current = 'done'
          return fb
        })
      }}
    />
  )
}

/**
 * Inner `key` resets fallback tier when the primary cover URL changes.
 */
export default function BookCover({ book, className, alt = '' }) {
  const title = book?.title || 'Book'
  const primarySrc = useMemo(() => coverSrc(book), [book])

  return (
    <CoverImg
      key={primarySrc}
      primarySrc={primarySrc}
      title={title}
      isbn={book?.isbn}
      className={className}
      alt={alt}
    />
  )
}
