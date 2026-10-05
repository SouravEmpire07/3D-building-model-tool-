/**
 * The console arrives as the shape it will be, not as a spinner in the middle
 * of an empty page. Every one of these surfaces reads as a title and a list of
 * rows, so the skeleton is that and nothing more.
 *
 * This sits at the group root, so it covers the ledger, manage, create and
 * leads alike; the nav is already painted by the layout above it.
 */
export default function PlatformLoading() {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10" aria-busy="true">
      <span className="sr-only" role="status">Loading</span>

      {/* Sized to the type that will replace it: a 34px serif title. */}
      <div className="pl-skel h-[34px] w-[210px]" />

      <div className="mt-8 border-t border-[color:var(--pl-line)]">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="flex items-center gap-6 border-b border-[color:var(--pl-line-soft)] py-5"
          >
            <div className="min-w-0 flex-1">
              <div className="pl-skel h-[15px] w-[45%] max-w-[190px]" />
              <div className="pl-skel mt-2 h-[11px] w-[30%] max-w-[140px]" />
            </div>
            <div className="pl-skel hidden h-[13px] w-[46px] sm:block" />
            <div className="pl-skel hidden h-[13px] w-[46px] md:block" />
            <div className="pl-skel h-[13px] w-[80px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
