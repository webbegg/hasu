import { Fragment } from 'react'

const TOKEN = /(--[\w-]+|#\d+|[\w-]+\.spec\.ts|\w+\(\)|(?<=^|\s)\/[\w/]+|WEB-\d+)/g

/** Plain text, with code-like tokens set in mono so they're easy to spot. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(TOKEN)
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <code key={i}>{p}</code> : <Fragment key={i}>{p}</Fragment>))}
    </>
  )
}
