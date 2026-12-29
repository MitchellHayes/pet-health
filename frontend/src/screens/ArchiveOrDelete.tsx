import { type FormEvent, useId, useState } from 'react'

import { isConflict, send } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { LoadError } from '../components/LoadError'
import { Modal } from '../components/Modal'
import { deleteOnce } from '../forms/deleteOnce'
import { FormProblem, type Submit, useSubmit } from '../forms/useSubmit'
import type { CareEvent, CareItem, DocumentInfo, Pet, Visit, Weight } from '../types'
import { useLoad } from '../useLoad'
import { count, join } from '../words'

/** Puts a pet in the archive, or takes it out. Nothing else about it changes. */
export const setArchived = (id: number, archived: boolean) =>
  send<Pet>('PUT', `/pets/${id}/archived`, { archived })

type Props = { pet: Pet; reload(): Promise<unknown>; onDone(text: string): void }

/** Under a pet's form. A pet is archived first, and only from there can it be deleted. */
export function ArchiveOrDelete(props: Props) {
  // Here, because a refusal can swap one button for the other and still has to be explained.
  const submit = useSubmit()
  const Choice = props.pet.archived ? DeletePet : ArchivePet
  return (
    <div ref={submit.ref} className="form delete-record">
      <FormProblem submit={submit} />
      <Choice {...props} submit={submit} />
    </div>
  )
}

function ArchivePet({ pet, submit, onDone }: Props & { submit: Submit }) {
  const [asking, setAsking] = useState(false)

  function archive() {
    setAsking(false)
    void submit.run(
      () => setArchived(pet.id, true),
      () => onDone(`Archived ${pet.name}`),
    )
  }

  return (
    <>
      <button type="button" className="button quiet" disabled={submit.blocked} onClick={() => setAsking(true)}>
        Archive {pet.name}
      </button>
      {asking && (
        <ConfirmDialog
          title={`Archive ${pet.name}?`}
          text="You will no longer see this pet or its reminders, and its proof is no longer saved offline. Nothing is deleted, and you can restore it in Settings."
          confirmLabel="Archive"
          isSafe
          onConfirm={archive}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  )
}

function DeletePet({ pet, submit, reload, onDone }: Props & { submit: Submit }) {
  const [asking, setAsking] = useState(false)
  const ofPet = `?pet_id=${pet.id}`
  const items = useLoad<CareItem[]>(`/care-items${ofPet}`)
  const events = useLoad<CareEvent[]>(`/care-events${ofPet}`)
  const visits = useLoad<Visit[]>(`/visits${ofPet}`)
  const weights = useLoad<Weight[]>(`/weights${ofPet}`)
  const files = useLoad<DocumentInfo[]>(`/documents${ofPet}`)

  const failed = [items, events, visits, weights, files].find((each) => each.error)
  if (failed) return <LoadError error={failed.error!} reload={failed.reload} />
  // Without these, the question couldn't say what goes.
  if (!items.data || !events.data || !visits.data || !weights.data || !files.data) return null

  const vaccines = items.data.filter((item) => item.kind === 'shot').length
  const goes: [number, string][] = [
    [vaccines, 'vaccine'],
    [items.data.length - vaccines, 'med'],
    [events.data.length, 'record'],
    [visits.data.length, 'visit'],
    [weights.data.length, 'weight'],
    [files.data.length, 'file'],
  ]
  const parts = goes.filter(([number]) => number > 0)
  const total = parts.reduce((sum, [number]) => sum + number, 0)
  const what = join(parts.map(([number, noun]) => count(number, noun)))

  function remove() {
    setAsking(false)
    void submit.run(
      async () => {
        try {
          await deleteOnce(`/pets/${pet.id}`)
        } catch (error) {
          // It has been restored since. Reloading offers to archive it instead.
          if (isConflict(error)) await reload()
          throw error
        }
      },
      () => onDone(`Deleted ${pet.name}`),
    )
  }

  return (
    <>
      <button type="button" className="button danger" disabled={submit.blocked} onClick={() => setAsking(true)}>
        Delete {pet.name}
      </button>
      {asking && (
        <TypeName
          name={pet.name}
          text={`${total === 0 ? 'Nothing was logged for this pet.' : `${what} ${total === 1 ? 'goes' : 'go'} too.`} This can't be undone.`}
          onConfirm={remove}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  )
}

/** Whether they are the same but for capitals, spaces around it, and the quotes a phone types. */
const isSame = (typed: string, name: string) => {
  const plain = (text: string) => text.trim().toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  return plain(typed) === plain(name)
}

/** Asks for the pet's name, because a stray tap must not be enough. */
function TypeName({
  name,
  text,
  onConfirm,
  onCancel,
}: {
  name: string
  text: string
  onConfirm(): void
  onCancel(): void
}) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const matches = isSame(typed, name)

  function confirm(event: FormEvent) {
    event.preventDefault()
    if (matches) onConfirm()
  }

  return (
    <Modal title={`Delete ${name} for good?`} text={text} onCancel={onCancel}>
      <form className="type-name" onSubmit={confirm}>
        <div className="stacked">
          <label htmlFor={id}>Type {name} to confirm</label>
          <input
            id={id}
            data-first-focus
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <div className="actions">
          <button type="submit" className="button danger" disabled={!matches}>
            Delete for good
          </button>
          <button type="button" className="button quiet cancel" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}
