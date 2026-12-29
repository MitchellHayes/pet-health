import { Modal } from './Modal'

/**
 * Asks before something that can't be undone, or with `isSafe` something that can. `other` is a
 * second way to go ahead.
 */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  isSafe = false,
  onConfirm,
  other,
  onCancel,
}: {
  title: string
  text: string
  confirmLabel: string
  isSafe?: boolean
  onConfirm(): void
  other?: { label: string; run(): void }
  onCancel(): void
}) {
  return (
    <Modal title={title} text={text} onCancel={onCancel}>
      <div className="actions">
        <button type="button" className={isSafe ? 'button' : 'button danger'} onClick={onConfirm}>
          {confirmLabel}
        </button>
        {other && (
          <button type="button" className="button secondary" onClick={other.run}>
            {other.label}
          </button>
        )}
        {/* Last on the screen, but what has focus when the dialog opens. */}
        <button type="button" className="button quiet cancel" data-first-focus onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Modal>
  )
}
