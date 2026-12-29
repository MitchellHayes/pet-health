import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { PetFace } from '../components/PetFace'
import { NewHeader } from '../components/FormHeader'
import { focusHeading, Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { longDay } from '../dates'
import { PetForm } from '../forms/PetForm'
import { ItemForm, type ItemFormHandle } from '../forms/ItemForm'
import { petIn } from '../paths'
import type { CareItem, Pet } from '../types'
import { useLoad } from '../useLoad'

/**
 * First run: a pet, then its shots and meds. The pet being set up is in the address, so that
 * a reload or signing in again comes back to the same step.
 */
export function Setup() {
  const [params, setParams] = useSearchParams()
  const petId = Number(petIn(params)) || null
  const shown = useRef(petId)

  // The address changes but the screen doesn't, so the heading has to be focused from here.
  useEffect(() => {
    if (shown.current === petId) return
    shown.current = petId
    window.scrollTo(0, 0)
    focusHeading()
  }, [petId])

  // Replaced, so that Back can't return to an empty form and add the same pet twice.
  const show = (search: Record<string, string>) => setParams(search, { replace: true })

  if (petId === null) {
    return <NewPet onSaved={(pet) => show({ pet: String(pet.id) })} />
  }
  return <ShotsAndMeds key={petId} petId={petId} onAnotherPet={() => show({})} />
}

/** Without a pet every screen leads here, so there is nothing to close it for. */
function NewPet({ onSaved }: { onSaved(pet: Pet): void }) {
  const { data, error } = useLoad<Pet[]>('/pets')
  const canClose = error !== undefined || (data !== undefined && data.length > 0)
  return (
    <>
      <NewHeader title="Add a pet" closeTo={canClose ? '/' : undefined} />
      <PetForm onSaved={onSaved} />
    </>
  )
}

function ShotsAndMeds({ petId, onAnotherPet }: { petId: number; onAnotherPet(): void }) {
  const pet = useLoad<Pet>(`/pets/${petId}`)
  const items = useLoad<CareItem[]>(`/care-items?pet_id=${petId}`)
  const navigate = useNavigate()
  const message = useMessage()
  const [added, setAdded] = useState(0)
  const next = useRef<HTMLHeadingElement>(null)
  const form = useRef<ItemFormHandle>(null)
  const [saving, setSaving] = useState(false)
  // Where the person was going, held while they are asked about what they typed.
  const [leaving, setLeaving] = useState<{ name: string; go(): void } | null>(null)

  function leave(go: () => void) {
    const unsaved = form.current?.unsaved()
    if (unsaved) setLeaving({ name: unsaved.name, go })
    else go()
  }

  // The button that was pressed goes with the old form.
  useEffect(() => {
    if (added > 0) next.current?.focus()
  }, [added])

  const error = pet.error ?? items.error
  return (
    <>
      <div className="setup-header">
        <div className="lead">
          <div className="lead-words">
            <Heading title={pet.data ? `Vaccines and meds for ${pet.data.name}` : 'Vaccines and meds'} />
          </div>
          {pet.data && <PetFace name={pet.data.name} size={72} />}
        </div>
      </div>
      {error && <LoadError error={error} reload={pet.error ? pet.reload : items.reload} />}
      {items.data && items.data.length > 0 && (
        <section className="settings-part">
          <h2 id="added">Added so far</h2>
          <ul className="rows row-card" aria-labelledby="added">
            {items.data.map((item) => (
              <li key={item.id} className="added-row name-and-status">
                <strong>{item.name}</strong>
                <span className="muted">
                  {item.next_due ? `Due ${longDay(item.next_due)}` : 'No due date'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="section">
        <h2 ref={next} tabIndex={-1}>
          Add a vaccine or med
        </h2>
        <ItemForm
          ref={form}
          key={added}
          petId={petId}
          onSaving={setSaving}
          onSaved={(item) => {
            message.show(`Added ${item.name}`)
            setAdded((count) => count + 1)
            void items.reload()
          }}
        />
      </section>
      <div className="actions">
        <button
          type="button"
          className="button secondary"
          disabled={saving}
          onClick={() => leave(onAnotherPet)}
        >
          Add another pet
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={saving}
          onClick={() => leave(() => navigate('/'))}
        >
          Done
        </button>
      </div>
      {leaving && (
        <ConfirmDialog
          title={`Leave without adding ${leaving.name || 'this vaccine or med'}?`}
          text="What you typed will be lost."
          confirmLabel="Leave"
          onConfirm={() => {
            setLeaving(null)
            leaving.go()
          }}
          onCancel={() => setLeaving(null)}
        />
      )}
    </>
  )
}
