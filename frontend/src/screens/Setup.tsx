import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { DogFace } from '../components/DogFace'
import { focusHeading, Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { longDay } from '../dates'
import { DogForm } from '../forms/DogForm'
import { ItemForm } from '../forms/ItemForm'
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
    return (
      <>
        <Heading title="Add a dog" />
        <DogForm onSaved={(dog) => show({ dog: String(dog.id) })} />
      </>
    )
  }
  return <ShotsAndMeds key={dogId} dogId={dogId} onAnotherDog={() => show({})} />
}

function ShotsAndMeds({ dogId, onAnotherDog }: { dogId: number; onAnotherDog(): void }) {
  const dog = useLoad<Dog>(`/dogs/${dogId}`)
  const items = useLoad<CareItem[]>(`/care-items?dog_id=${dogId}`)
  const navigate = useNavigate()
  const message = useMessage()
  const [added, setAdded] = useState(0)
  const next = useRef<HTMLHeadingElement>(null)

  // The button that was pressed goes with the old form.
  useEffect(() => {
    if (added > 0) next.current?.focus()
  }, [added])

  const error = dog.error ?? items.error
  return (
    <>
      <Heading title={dog.data ? `Shots and meds for ${dog.data.name}` : 'Shots and meds'} />
      {error && <LoadError error={error} reload={dog.error ? dog.reload : items.reload} />}
      {items.data && items.data.length > 0 && (
        <section className="card">
          {dog.data && <DogFace name={dog.data.name} size={56} />}
          <h2 id="added">Added so far</h2>
          <ul className="rows" aria-labelledby="added">
            {items.data.map((item) => (
              <li key={item.id}>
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
          Add a shot or med
        </h2>
        <ItemForm
          key={added}
          dogId={dogId}
          onSaved={(item) => {
            message.show(`Added ${item.name}`)
            setAdded((count) => count + 1)
            void items.reload()
          }}
        />
      </section>
      <div className="actions">
        <button type="button" className="button secondary" onClick={onAnotherDog}>
          Add another dog
        </button>
        <button type="button" className="button" onClick={() => navigate('/')}>
          Done
        </button>
      </div>
    </>
  )
}
