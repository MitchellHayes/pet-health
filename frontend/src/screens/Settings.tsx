import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { isConflict } from '../api'
import { Chevron, ChevronDown } from '../components/Chevron'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { PetFace } from '../components/PetFace'
import { EditHeader } from '../components/FormHeader'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { PetForm, NEW_PET } from '../forms/PetForm'
import { deleteOnce } from '../forms/deleteOnce'
import { saveOver } from '../forms/edits'
import { itemBody, ItemForm, type ItemFormHandle, newItemKey } from '../forms/ItemForm'
import { hasDraft } from '../forms/useDraft'
import { FormProblem, useSubmit } from '../forms/useSubmit'
import { isMany } from '../pets'
import { type Theme, theme } from '../theme'
import type { CareEvent, CareItem, DocumentInfo, Pet } from '../types'
import { reloadShown, useLoad } from '../useLoad'
import { breedOf, count, repeatText } from '../words'
import { ArchiveOrDelete, setArchived } from './ArchiveOrDelete'

export function Settings() {
  const pets = useLoad<Pet[]>('/pets')
  const items = useLoad<CareItem[]>('/care-items')
  const archived = useLoad<Pet[]>('/pets?archived=true')
  const message = useMessage()
  const failed = [pets, items, archived].find((each) => each.error)
  const loaded = pets.data && items.data && archived.data
  const Card = isMany(pets.data ?? []) ? FoldedPet : PetItems
  const cards =
    loaded &&
    pets.data!.map((pet) => (
      <Card
        key={pet.id}
        pet={pet}
        items={items.data!.filter((item) => item.pet_id === pet.id && item.active)}
        onAdded={(item) => {
          message.show(`Added ${item.name}`)
          void items.reload()
        }}
      />
    ))

  return (
    <>
      <EditHeader title="Settings" backTo="/" backLabel="Back to Today" />
      <div className="settings">
        {failed && <LoadError error={failed.error!} reload={failed.reload} />}
        {loaded && (
          <>
            {isMany(pets.data!) ? (
              <section className="settings-part pet-cards" aria-labelledby="pets">
                <h2 id="pets">Pets</h2>
                {cards}
              </section>
            ) : (
              cards
            )}
            <Reveal label="Add a pet" draftKey={NEW_PET}>
              {(close) => (
                <PetForm
                  inSettings
                  onCancel={close}
                  onSaved={(pet) => {
                    message.show(`Added ${pet.name}`)
                    // Closed before the reload, so that there is no form left to send twice.
                    close()
                    // All of it: until now there may have been only archived pets.
                    void reloadShown()
                  }}
                />
              )}
            </Reveal>
            <NotTracked pets={pets.data!} items={items.data!} reload={items.reload} />
            <Archived pets={archived.data!} />
          </>
        )}
        <ThemeChoice />
      </div>
    </>
  )
}

/** What an item is, for its row in the pet's list. Most are vaccines, so those say nothing. */
function about({ kind, repeat_every: every, repeat_unit: unit }: CareItem): string | null {
  if (kind === 'shot') return null
  return every && unit ? repeatText(every, unit) : 'Med'
}

function ItemLink({ item, children }: { item: CareItem; children: ReactNode }) {
  return (
    <Link to={`/settings/items/${item.id}`} data-item={item.id} className="row-link item-link">
      <span className="name-and-status">
        <strong>{item.name}</strong> {children !== null && <span className="muted">{children}</span>}
      </span>
      <Chevron />
    </Link>
  )
}

type PetProps = { pet: Pet; items: CareItem[]; onAdded(item: CareItem): void }

function PetItems({ pet, items, onAdded }: PetProps) {
  return (
    <section className="settings-part" aria-labelledby={`pet-${pet.id}`}>
      <div className="pet-title">
        <PetFace pet={pet} size={44} />
        <h2 id={`pet-${pet.id}`}>{pet.name}</h2>
        <Link to={`/settings/pets/${pet.id}`}>
          Edit <span className="visually-hidden">{pet.name}</span>
        </Link>
      </div>
      <Items pet={pet} items={items} onAdded={onAdded} />
    </section>
  )
}

/** The cards that are open, by pet, for as long as the app is: opening an item leaves this screen. */
const unfolded = new Set<number>()

/** The same as a card that is closed at first, for when there are many pets. */
function FoldedPet({ pet, items, onAdded }: PetProps) {
  // What was typed is kept while the card is closed, but only an open one shows that it is there.
  const [isOpen, setIsOpen] = useState(() => unfolded.has(pet.id) || hasDraft(newItemKey(pet.id)))

  function turn() {
    if (isOpen) unfolded.delete(pet.id)
    else unfolded.add(pet.id)
    setIsOpen(!isOpen)
  }

  const heading = (
    <h3>
      <button
        type="button"
        id={`pet-${pet.id}`}
        className="fold fold-pet"
        aria-expanded={isOpen}
        onClick={turn}
      >
        <PetFace pet={pet} size={44} />
        <span className="face-words">
          <strong>{pet.name}</strong> <span className="muted">{tracked(items)}</span>
        </span>
        <ChevronDown />
      </button>
    </h3>
  )
  return (
    <div role="group" aria-label={pet.name}>
      {isOpen ? (
        <Items pet={pet} items={items} onAdded={onAdded} heading={heading} />
      ) : (
        <div className="row-card">{heading}</div>
      )}
    </div>
  )
}

/** `2 vaccines, 1 med` */
function tracked(items: CareItem[]): string {
  const vaccines = items.filter((item) => item.kind === 'shot').length
  const meds = items.length - vaccines
  const parts = [vaccines > 0 && count(vaccines, 'vaccine'), meds > 0 && count(meds, 'med')]
  return parts.filter(Boolean).join(', ') || 'No vaccines or meds yet'
}

/** A pet's card, with a way to add to it. With a `heading` it also has the way to edit the pet. */
function Items({ pet, items, onAdded, heading }: PetProps & { heading?: ReactNode }) {
  return (
    <Reveal
      label={
        <>
          Add a vaccine or med <span className="visually-hidden">for {pet.name}</span>
        </>
      }
      draftKey={newItemKey(pet.id)}
      heading={heading}
      rows={items.map((item) => (
        <li key={item.id}>
          <ItemLink item={item}>{about(item)}</ItemLink>
        </li>
      ))}
      last={
        heading && (
          <Link to={`/settings/pets/${pet.id}`} className="add-row">
            Edit {pet.name}
          </Link>
        )
      }
    >
      {(close) => (
        <ItemForm
          petId={pet.id}
          inSettings
          onCancel={close}
          onSaved={(item) => {
            onAdded(item)
            close()
          }}
        />
      )}
    </Reveal>
  )
}

/**
 * A button that opens a form in its place, and takes focus back when the form closes. The form
 * is given `close` for its Cancel button. It starts open if something typed into the form is
 * waiting under `draftKey`, as after signing in again. With `rows`, the button is the last row of
 * a card that has them, and the form comes under that card. `heading` and `last` are around them.
 */
function Reveal({
  label,
  draftKey,
  rows,
  heading,
  last,
  children,
}: {
  label: ReactNode
  draftKey: string
  rows?: ReactNode[]
  heading?: ReactNode
  last?: ReactNode
  children(close: () => void): ReactNode
}) {
  const [open, setOpen] = useState(() => hasDraft(draftKey))
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(false)

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('input:not([type=radio])')?.focus()
    else if (wasOpen.current) button.current?.focus()
    wasOpen.current = open
  }, [open])

  const opener = !open && (
    <button
      ref={button}
      type="button"
      className={rows ? 'add-row' : 'button secondary'}
      onClick={() => setOpen(true)}
    >
      {label}
    </button>
  )
  const hasRows = rows !== undefined && rows.length > 0
  return (
    <>
      {rows && (heading || hasRows || opener) ? (
        <div className="row-card">
          {heading}
          {hasRows && <ul className="rows">{rows}</ul>}
          {opener}
          {last}
        </div>
      ) : (
        opener
      )}
      {open && (
        <div ref={panel} className="form">
          {children(() => setOpen(false))}
        </div>
      )}
    </>
  )
}

/** Focuses the first of these that is there: a row, or the card that is closed over it. */
function focusFirst(...selectors: string[]) {
  const all = selectors.map((each) => document.querySelector<HTMLElement>(each))
  all.find((each) => each !== null)?.focus()
}

function NotTracked({
  pets,
  items,
  reload,
}: {
  pets: Pet[]
  items: CareItem[]
  reload(): Promise<unknown>
}) {
  const message = useMessage()
  const submit = useSubmit()
  const [restored, setRestored] = useState<number | null>(null)
  const inactive = items.filter((item) => !item.active)

  // Its button goes with its row, so focus follows it back to the pet's list.
  useEffect(() => {
    if (restored === null) return
    const petId = items.find((item) => item.id === restored)?.pet_id
    focusFirst(`[data-item="${restored}"]`, `#pet-${petId}`)
  }, [restored])

  function trackAgain({ id, name }: CareItem) {
    void submit.run(
      async () => {
        await track(id, true)
        await reload()
      },
      () => {
        message.show(`Tracking ${name} again`)
        setRestored(id)
      },
    )
  }

  if (inactive.length === 0) return null
  return (
    <section ref={submit.ref} className="settings-part" aria-labelledby="not-tracked">
      <h2 id="not-tracked">Not tracked</h2>
      <FormProblem submit={submit} />
      <ul className="rows row-card">
        {inactive.map((item) => (
          <li key={item.id} className="with-button">
            <ItemLink item={item}>For {pets.find((pet) => pet.id === item.pet_id)?.name}</ItemLink>
            <button
              type="button"
              className="button secondary"
              aria-describedby={`stopped-${item.id}`}
              disabled={submit.blocked}
              onClick={() => trackAgain(item)}
            >
              Track again
            </button>
            <span id={`stopped-${item.id}`} hidden>
              {item.name}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The pets that are out of sight. Opening one leads to deleting it. */
function Archived({ pets }: { pets: Pet[] }) {
  const message = useMessage()
  const submit = useSubmit()
  const [restored, setRestored] = useState<number | null>(null)

  // Its button goes with its row, so focus follows the pet to where it is now.
  useEffect(() => {
    if (restored === null) return
    focusFirst(`a[href="/settings/pets/${restored}"]`, `button#pet-${restored}`)
  }, [restored])

  function restore({ id, name }: Pet) {
    void submit.run(
      async () => {
        await setArchived(id, false)
        await reloadShown()
      },
      () => {
        message.show(`Restored ${name}`)
        setRestored(id)
      },
    )
  }

  if (pets.length === 0) return null
  return (
    <section ref={submit.ref} className="settings-part" aria-labelledby="archived">
      <h2 id="archived">Archived</h2>
      <FormProblem submit={submit} />
      <ul className="rows row-card">
        {pets.map((pet) => (
          <li key={pet.id} className="with-button">
            <Link to={`/settings/pets/${pet.id}`} className="row-link archived-link">
              <PetFace pet={pet} size={44} />
              <span className="face-words">
                <strong>{pet.name}</strong> <span className="muted">{breedOf(pet)}</span>
              </span>
            </Link>
            <button
              type="button"
              className="button secondary"
              aria-describedby={`archived-${pet.id}`}
              disabled={submit.blocked}
              onClick={() => restore(pet)}
            >
              Restore
            </button>
            <span id={`archived-${pet.id}`} hidden>
              {pet.name}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Starts or stops tracking an item, which changes nothing else about it. */
const track = (id: number, active: boolean) =>
  saveOver<CareItem>(`/care-items/${id}`, (now) => ({ ...itemBody(now), active }))

const THEMES: [Theme, string][] = [
  ['auto', 'Same as phone'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

function ThemeChoice() {
  const [chosen, setChosen] = useState(theme.get)
  return (
    <fieldset className="choices heading">
      <legend>Theme</legend>
      <div className="segments">
        {THEMES.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="theme"
              checked={chosen === value}
              onChange={() => {
                theme.set(value)
                setChosen(value)
              }}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function EditPet() {
  const { id } = useParams()
  const { data, error, reload } = useLoad<Pet>(`/pets/${id}`)
  const navigate = useNavigate()
  const message = useMessage()

  function leave(text: string) {
    message.show(text)
    navigate('/settings')
    // Which pets there are decides whether the other screens can be opened.
    void reloadShown()
  }

  return (
    <>
      <EditHeader
        title={data ? `Edit ${data.name}` : 'Edit pet'}
        note={data?.archived ? 'In the archive' : undefined}
        backTo="/settings"
        backLabel="Back to Settings"
      />
      {error && <LoadError error={error} reload={reload} />}
      {data && (
        <>
          <PetForm key={data.id} pet={data} onSaved={(pet) => leave(`Saved ${pet.name}`)} />
          <ArchiveOrDelete pet={data} reload={reload} onDone={leave} />
        </>
      )}
    </>
  )
}

export function EditItem() {
  const { id } = useParams()
  const { data, error, reload } = useLoad<CareItem>(`/care-items/${id}`)
  // Both pets can have one by this name. The form works without knowing whose it is.
  const pets = useLoad<Pet[]>('/pets')
  const pet = pets.data?.find((each) => each.id === data?.pet_id)
  const navigate = useNavigate()
  const message = useMessage()
  const form = useRef<ItemFormHandle>(null)
  const [saving, setSaving] = useState(false)

  function leave(text: string) {
    message.show(text)
    navigate('/settings')
  }

  return (
    <>
      <EditHeader
        title={data ? `Edit ${data.name}` : 'Edit vaccine or med'}
        note={pet && `For ${pet.name}`}
        backTo="/settings"
        backLabel="Back to Settings"
      />
      {error && <LoadError error={error} reload={reload} />}
      {data && (
        <>
          <ItemForm
            ref={form}
            key={data.id}
            petId={data.pet_id}
            item={data}
            onSaving={setSaving}
            onSaved={(item) => leave(`Saved ${item.name}`)}
          />
          <StopOrDelete item={data} form={form} saving={saving} reload={reload} onDone={leave} />
        </>
      )}
    </>
  )
}

/** An item with records first stops being tracked, and only then can it be deleted. */
function StopOrDelete({
  item,
  form,
  saving,
  reload,
  onDone,
}: {
  item: CareItem
  form: RefObject<ItemFormHandle | null>
  /** Whether the form is being saved, which stopping would undo. */
  saving: boolean
  reload(): Promise<unknown>
  onDone(text: string): void
}) {
  const submit = useSubmit()
  const [asking, setAsking] = useState<'stop' | 'delete' | null>(null)
  const given = item.latest_events.length > 0
  const canDelete = !given || !item.active
  // What goes with it, to say so before it does.
  const events = useLoad<CareEvent[]>(given && canDelete ? `/care-events?care_item_id=${item.id}` : null)

  if (given && canDelete) {
    if (events.error) return <LoadError error={events.error} reload={events.reload} />
    if (!events.data) return null
  }
  const { text, hasOwnFiles } = whatGoes(events.data ?? [])

  function stop() {
    setAsking(null)
    void submit.run(
      () => track(item.id, false),
      () => onDone(`Stopped tracking ${item.name}`),
    )
  }

  function remove(paperwork: 'keep' | 'delete') {
    setAsking(null)
    void submit.run(
      async () => {
        try {
          await deleteOnce(`/care-items/${item.id}`, `?paperwork=${paperwork}`)
        } catch (error) {
          // It has been logged or tracked again since. Reloading offers to stop instead.
          if (isConflict(error)) await reload()
          throw error
        }
      },
      () => onDone(`Deleted ${item.name}`),
    )
  }

  return (
    <div ref={submit.ref} className="form delete-record">
      <FormProblem submit={submit} />
      <button
        type="button"
        className={canDelete ? 'button danger' : 'button quiet'}
        disabled={saving || submit.blocked}
        onClick={() => {
          if (canDelete) setAsking('delete')
          // It saves the item as it was, so anything typed above would be lost.
          else if (form.current?.unsaved()) setAsking('stop')
          else stop()
        }}
      >
        {canDelete ? 'Delete' : 'Stop tracking'}
      </button>
      {asking === 'delete' && !given && (
        <ConfirmDialog
          title={`Delete ${item.name}?`}
          text="Nothing was logged for it, so no records go with it."
          confirmLabel="Delete"
          onConfirm={() => remove('keep')}
          onCancel={() => setAsking(null)}
        />
      )}
      {asking === 'delete' && given && (
        <ConfirmDialog
          title={`Delete ${item.name} for good?`}
          text={text}
          confirmLabel="Delete for good"
          onConfirm={() => remove(hasOwnFiles ? 'delete' : 'keep')}
          other={
            hasOwnFiles
              ? { label: 'Delete, but keep the paperwork', run: () => remove('keep') }
              : undefined
          }
          onCancel={() => setAsking(null)}
        />
      )}
      {asking === 'stop' && (
        <ConfirmDialog
          title="Stop tracking without saving your changes?"
          text="What you typed will be lost."
          confirmLabel="Stop tracking"
          onConfirm={stop}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  )
}

/** What goes with an item that has these records. A file that others have too stays with them. */
function whatGoes(events: CareEvent[]): { text: string; hasOwnFiles: boolean } {
  const here = new Map<number, { file: DocumentInfo; uses: number }>()
  for (const { document: file } of events) {
    if (file) here.set(file.id, { file, uses: (here.get(file.id)?.uses ?? 0) + 1 })
  }
  const files = [...here.values()]
  const own = files.filter(({ file, uses }) => file.uses === uses).length
  const records = events.length === 1 ? 'record' : count(events.length, 'record')
  const sentences = [
    own > 0
      ? `Its ${records} and ${count(own, 'file')} go too.`
      : `Its ${records} ${events.length === 1 ? 'goes' : 'go'} too.`,
    files.length > own && 'A file that other records have stays.',
    "This can't be undone.",
  ]
  return { text: sentences.filter(Boolean).join(' '), hasOwnFiles: own > 0 }
}
