/**
 * Renders a schema.org payload as a JSON-LD script tag. The payload is
 * app-controlled, but we still escape "<" so any user-sourced text (e.g. a
 * project description containing "</script>") cannot break out of the tag.
 * Inline scripts are permitted by the production CSP ('unsafe-inline').
 */
export function JsonLd({ data }: { data: unknown }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
}
