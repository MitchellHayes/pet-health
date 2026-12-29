import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { DogFace } from '../components/DogFace'
import { NewHeader } from '../components/FormHeader'
import { focusHeading, Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { longDay } from '../dates'
import { DogForm } from '../forms/DogForm'
import { ItemForm, type ItemFormHandle } from '../forms/ItemForm'
import type { CareItem, Dog } from '../types'
import { useLoad } from '../useLoad'

/**
 * First run: a dog, then its shots and meds. The dog being set up is in the address, so that
 * a reload or signing in again comes back to the same step.
 */
export function Setup() {
  const [params, setParams] = useSearchParams()
  const dogId = Number(params.get('dog')) || null
  const shown = useRef(dogId)

  // The address changes but the screen doesn't, so the heading has to be focused from here.
  useEffect(() => {
    if (shown.current === dogId) return
    shown.current = dogId
    window.scrollTo(0, 0)
    focusHeading()
  }, [dogId])

  // Replaced, so that Back can't return to an empty form and add the same dog twice.
  const show = (search: Record<string, string>) => setParams(search, { replace: true })

  if (dogId === null) {
    return <NewDog onSaved={(dog) => show({ dog: String(dog.id) })} />
  }
  return <ShotsAndMeds key={dogId} dogId={dogId} onAnotherDog={() => show({})} />
}

/** Without a dog every screen leads here, so there is nothing to close it for. */
function NewDog({ onSaved }: { onSaved(dog: Dog): void }) {
  const { data, error } = useLoad<Dog[]>('/dogs')
  const canClose = error !== undefined || (data !== undefined && data.length > 0)
  return (
    <>
      <NewHeader title="Add a dog" closeTo={canClose ? '/' : undefined} />
      <DogForm onSaved={onSaved} />
    </>
  )
}

function ShotsAndMeds({ dogId, onAnotherDog }: { dogId: number; onAnotherDog(): void }) {
  const dog = useLoad<Dog>(`/dogs/${dogId}`)
  const items = useLoad<CareItem[]>(`/care-items?dog_id=${dogId}`)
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

  const error = dog.error ?? items.error
  return (
    <>
      <div className="setup-header">
        <div className="lead">
          <div className="lead-words">
            <Heading title={dog.data ? `Vaccines and meds for ${dog.data.name}` : 'Vaccines and meds'} />
          </div>
          {dog.data && <DogFace name={dog.data.name} size={72} />}
        </div>
      </div>
      {error && <LoadError error={error} reload={dog.error ? dog.reload : items.reload} />}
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
          dogId={dogId}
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
          onClick={() => leave(onAnotherDog)}
        >
          Add another dog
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
