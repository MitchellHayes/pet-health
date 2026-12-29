import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { ApiError, mayHaveHappened, send } from '../api'
import { DogPicker } from '../components/DogPicker'
import { Field } from '../components/Field'
import { NewHeader } from '../components/FormHeader'
import { focusHeading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { EventForm } from '../forms/EventForm'
import { ItemForm } from '../forms/ItemForm'
import { closeTo } from '../forms/openedFrom'
import { useSetPending } from '../forms/pending'
import { useOpening } from '../forms/useDraft'
import { VisitForm } from '../forms/VisitForm'
import { WeightForm } from '../forms/WeightForm'
import { useSession } from '../session'
import type { CareItem, Today } from '../types'
import { reloadShown, useLoad } from '../useLoad'

const TABS = [
  ['shot', 'Vaccine'],
  ['med', 'Med'],
  ['visit', 'Visit'],
  ['weight', 'Weight'],
] as const
type Tab = (typeof TABS)[number][0]

const TITLES: Record<Tab, string> = {
  shot: 'Log a vaccine',
  med: 'Log a med',
  visit: 'Log a visit',
  weight: 'Log a weight',
}

/** What the list of items holds when a new one is being added. */
const NEW = 'new'

/**
 * Adds a shot, dose, visit or weight. What is picked is in the address, so that Today can open
 * it filled in, and signing in again comes back to it. Whatever the address names that isn't
 * there any more is left for the person to pick.
 */
export function Add() {
  const today = useLoad<Today>('/today')
  const items = useLoad<CareItem[]>('/care-items')
  const error = today.error ?? items.error
  const opening = useOpening()
  const shownOpening = useRef(opening)
  const [params] = useSearchParams()
  const { state } = useLocation()

  // Opened again from itself: the path is the same, so the heading has to be focused from here.
  // What was loaded can be from yesterday.
  useEffect(() => {
    if (shownOpening.current === opening) return
    shownOpening.current = opening
    window.scrollTo(0, 0)
    focusHeading()
    void today.reload()
    void items.reload()
  }, [opening])

  return (
    <>
      <NewHeader
        title={TITLES[asked(params, today.data?.dogs ?? [], (items.data ?? []).filter((item) => item.active)).tab]}
        closeTo={closeTo(state)}
      />
      {error && <LoadError error={error} reload={today.error ? today.reload : items.reload} />}
      {today.data && today.data.dogs.length > 0 && items.data && (
        <Record
          key={opening}
          today={today.data}
          items={items.data}
          reloadItems={items.reload}
        />
      )}
    </>
  )
}

/** What the address names, as far as it is there and fits together. */
function asked<D extends { id: number }>(params: URLSearchParams, dogs: D[], active: CareItem[]) {
  const find = <T extends { id: number }>(all: T[], name: string) =>
    all.find(({ id }) => String(id) === params.get(name))
  const dog = find(dogs, 'dog')
  const type = TABS.find(([value]) => value === params.get('type'))?.[0]
  const found = find(active, 'item')
  const item =
    found && found.dog_id === (dog?.id ?? found.dog_id) && found.kind === (type ?? found.kind)
      ? found
      : null
  const tab: Tab = type ?? item?.kind ?? 'shot'
  return { tab, item, dog: dog ?? dogs.find(({ id }) => id === item?.dog_id) }
}

function Record({
  today: { today, dogs },
  items,
  reloadItems,
}: {
  today: Today
  items: CareItem[]
  reloadItems(): Promise<CareItem[] | undefined>
}) {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const message = useMessage()
  const { check } = useSession()
  // Kept apart from the list, so that a new item stays chosen even if that can't be reloaded.
  const [added, setAdded] = useState<CareItem[]>([])
  // While something is saved, what it is for can't change.
  const [savingRecord, setSavingRecord] = useState(false)
  const [savingItem, setSavingItem] = useState(false)
  const saving = savingRecord || savingItem
  useSetPending(saving)
  const list = useRef<HTMLSelectElement>(null)
  const focusList = useRef(false)

  // The button that added an item has gone. The list can take focus once it is enabled again.
  useEffect(() => {
    if (!focusList.current || saving) return
    focusList.current = false
    list.current?.focus()
  })

  const active = [...items, ...added.filter(({ id }) => !items.some((item) => item.id === id))].filter(
    (item) => item.active,
  )
  const { tab, item, dog: askedDog } = asked(params, dogs, active)
  const dog = askedDog ?? dogs[0]
  const isAdding = params.get('item') === NEW

  function pick(next: { tab?: Tab; dogId?: number; item?: string }) {
    const search = { type: next.tab ?? tab, dog: String(next.dogId ?? dog.id) }
    setParams(next.item ? { ...search, item: next.item } : search, { replace: true, state })
  }

  /** `record` is where the new record is in the API. A file it uploaded goes with it on Undo. */
  function saved(name: string, record: string, uploaded = false) {
    const path = uploaded ? `${record}?paperwork=delete` : record
    message.show(`${name} saved for ${dog.name}`, { label: 'Undo', run: () => void undo(name, path) })
    navigate(`/dogs/${dog.id}`)
  }

  /** Deletes what was just saved. This screen has gone by then, and another shows the result. */
  async function undo(name: string, path: string) {
    const what = `${name} for ${dog.name}`
    try {
      await send('DELETE', path)
    } catch (error) {
      // Already gone is what was wanted.
      if (!(error instanceof ApiError && error.status === 404)) {
        message.show(
          mayHaveHappened(error)
            ? `Couldn't confirm the undo. ${what} may still be saved.`
            : `Couldn't undo it. ${what} is still saved.`,
          { label: 'Undo', run: () => void undo(name, path) },
        )
        // Last, so that the notice takes focus.
        check(error)
        return
      }
    }
    await reloadShown()
    message.show(`Undone: ${what}.`)
  }

  const isShot = tab === 'shot'
  const picker = (kind: 'shot' | 'med') => (problem: string | undefined) => (
    <>
      <Field label={isShot ? 'Vaccine' : 'Medicine'} name="care_item_id" error={problem}>
        <select
          ref={list}
          className="pick"
          disabled={saving}
          value={item?.id ?? (isAdding ? NEW : '')}
          onChange={(event) => pick({ item: event.target.value })}
        >
          <option value="">Choose one</option>
          {active
            .filter((each) => each.dog_id === dog.id && each.kind === kind)
            .map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          <option value={NEW}>Add a new one…</option>
        </select>
      </Field>
      {isAdding && (
        <div role="group" aria-label={isShot ? 'New vaccine' : 'New medicine'} className="new-item">
          <ItemForm
            key={dog.id}
            dogId={dog.id}
            kind={kind}
            short
            onSaving={setSavingItem}
            onSaved={(created) => {
              message.show(`Added ${created.name}`)
              setAdded((before) => [...before, created])
              pick({ item: String(created.id) })
              focusList.current = true
              void reloadItems()
            }}
          />
        </div>
      )}
    </>
  )

  return (
    <>
      <div role="group" aria-label="Kind of record" className="segments">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === tab}
            disabled={saving}
            onClick={() => value !== tab && pick({ tab: value })}
          >
            {label}
          </button>
        ))}
      </div>
      <DogPicker
        dogs={dogs}
        value={dog.id}
        disabled={saving}
        onChange={(dogId) => dogId !== dog.id && pick({ dogId })}
      />
      {(tab === 'shot' || tab === 'med') && (
        <EventForm
          key={tab}
          kind={tab}
          item={item}
          today={today}
          dogId={dog.id}
          dogName={dog.name}
          onSaving={setSavingRecord}
          picker={picker(tab)}
          onSaved={({ id }, uploaded) => saved(item!.name, `/care-events/${id}`, uploaded)}
        />
      )}
      {tab === 'visit' && (
        <VisitForm
          dogId={dog.id}
          today={today}
          dogName={dog.name}
          onSaving={setSavingRecord}
          onSaved={({ id }, uploaded) => saved('Visit', `/visits/${id}`, uploaded)}
        />
      )}
      {tab === 'weight' && (
        <WeightForm
          dogId={dog.id}
          today={today}
          dogName={dog.name}
          onSaving={setSavingRecord}
          onSaved={({ id }) => saved('Weight', `/weights/${id}`)}
        />
      )}
    </>
  )
}
