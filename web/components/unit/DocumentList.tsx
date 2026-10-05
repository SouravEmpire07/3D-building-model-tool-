import type { ProjectDocument } from '@/types/db';
import type { UnitDocument } from '@/lib/queries';

/**
 * Public list of downloadable documents. Every link goes through
 * /api/docs/[id], which signs a short-lived URL after checking the project is
 * published — the bucket path is never in the page. Works for project AND
 * unit documents; map rows with the helpers below.
 *
 * Server Component: no hooks, no client bundle.
 */

export interface DocumentItem {
  id: string;
  title: string;
  meta?: string | null;
  /** Uppercased file extension ("PDF", "DWG") derived from the stored path. */
  format?: string | null;
  /** Optional grouping heading (e.g. "Approvals", "Legal"). */
  category?: string | null;
}

/**
 * File type from the stored path. Byte size is deliberately NOT shown: nothing
 * records it, and a HEAD request per row on a cached page is not worth it.
 */
function formatOf(fileUrl: string | null | undefined): string | null {
  if (!fileUrl) return null;
  const ext = fileUrl.split('?')[0].split('#')[0].split('.').pop() ?? '';
  if (!ext || ext.length > 5 || !/^[a-z0-9]+$/i.test(ext)) return null;
  return ext.toUpperCase();
}

export function projectDocumentItems(rows: ProjectDocument[]): DocumentItem[] {
  return [...rows]
    .sort((a, b) => a.display_order - b.display_order)
    .map((r) => ({
      id: r.id,
      title: r.title,
      meta: r.meta,
      format: r.kind?.toUpperCase() ?? formatOf(r.file_url),
      category: r.category,
    }));
}

export function unitDocumentItems(rows: UnitDocument[]): DocumentItem[] {
  return rows.map((r) => ({
    id: r.id,
    title: r.display_name,
    format: formatOf(r.file_url),
  }));
}

interface Props {
  documents: DocumentItem[];
}

export default function DocumentList({ documents }: Props) {
  if (!documents.length) return null;

  // Group by category, keeping first-seen order; uncategorised rows go first.
  const groups = new Map<string, DocumentItem[]>();
  for (const d of documents) {
    const key = d.category?.trim() ?? '';
    const list = groups.get(key) ?? [];
    list.push(d);
    groups.set(key, list);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0));

  return (
    <div className="panel overflow-hidden">
      {ordered.map(([category, items], gi) => (
        <div key={category || '_'} className={gi > 0 ? 'border-t border-[color:var(--color-line)]' : ''}>
          {category && <p className="hd px-4 pb-1 pt-3">{category}</p>}
          <ul className="m-0 list-none p-0">
            {items.map((d) => (
              <li key={d.id} className="border-t border-[color:var(--color-line-soft)] first:border-t-0">
                <a
                  href={`/api/docs/${d.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-3.5 px-4 py-3 transition hover:bg-[color:var(--color-paper)]"
                >
                  <DocIcon />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{d.title}</span>
                    <span className="mono block text-[11px] text-[color:var(--color-muted)]">
                      {[d.format, d.meta].filter(Boolean).join(' · ') || 'Opens in a new tab'}
                    </span>
                  </span>
                  <span className="btn btn-ghost shrink-0 px-3 py-1.5 text-[12.5px] group-hover:border-[color:var(--color-accent)] group-hover:text-[color:var(--color-accent)]">
                    Open
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function DocIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0 text-[color:var(--color-faint)]"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h4" />
    </svg>
  );
}
