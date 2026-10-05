'use client';

/**
 * A destructive act, in two steps, saying exactly what is lost.
 *
 * The armed key is held by the caller so only ONE confirmation can be open in
 * the whole layer at a time — arming a second question closes the first, which
 * is the only way "yes, delete it" stays attached to the thing you were
 * looking at.
 *
 * `question` is the copy that matters: it names the thing and states the loss.
 * Where nothing is lost (deleting a phase un-assigns its units, it does not
 * delete them) it says that too — a warning that overstates the damage is read
 * once and then ignored forever.
 */
export default function Confirm({
  armed, onArm, onCancel, onConfirm, busy, trigger, question, action, compact, disabled,
}: {
  armed: boolean;
  onArm: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
  /** The quiet control that opens the question. */
  trigger: string;
  /** What is lost, in one sentence. */
  question: string;
  /** The label on the red button — repeat the noun, never just "Confirm". */
  action: string;
  /** Row-level: the question sits beside the buttons instead of above them. */
  compact?: boolean;
  disabled?: boolean;
}) {
  if (!armed) {
    return (
      <button
        type="button"
        className="pj-btn pj-btn-quiet pj-btn-sm"
        onClick={onArm}
        disabled={disabled}
      >
        {trigger}
      </button>
    );
  }

  const buttons = (
    <>
      <button
        type="button"
        className={`pj-btn pj-btn-danger pj-btn-sm ${busy ? 'pj-busy' : ''}`}
        onClick={onConfirm}
        disabled={busy}
      >
        {busy ? 'Deleting' : action}
      </button>
      <button
        type="button"
        className="pj-btn pj-btn-ghost pj-btn-sm"
        onClick={onCancel}
        disabled={busy}
      >
        Cancel
      </button>
    </>
  );

  if (compact) {
    return (
      <span className="pj-open flex flex-wrap items-center gap-2">
        <span className="pj-meta">{question}</span>
        {buttons}
      </span>
    );
  }

  return (
    <div className="pj-well pj-open flex max-w-[62ch] flex-col gap-2.5 p-3" role="alertdialog">
      <p className="pj-meta m-0">{question}</p>
      <div className="flex flex-wrap gap-2">{buttons}</div>
    </div>
  );
}
