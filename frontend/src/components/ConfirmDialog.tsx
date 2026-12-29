import { Modal } from './Modal'

/** Asks before something that can't be undone. `other` is a second way to go ahead. */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  onConfirm,
  other,
  onCancel,
}: {
  title: string
  text: string
  confirmLabel: string
  onConfirm(): void
  other?: { label: string; run(): void }
  onCancel(): void
}) {
  return (
    <Modal title={title} text={text} onCancel={onCancel}>
      <div className="actions">
        {/* First, so that it is what has focus when the dialog opens. */}
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
        {other && (
          <button type="button" className="button secondary" onClick={other.run}>
            {other.label}
          </button>
        )}
        <button type="button" className="button danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
