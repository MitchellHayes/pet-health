import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { isConflict } from '../api'
import { Chevron } from '../components/Chevron'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DogFace } from '../components/DogFace'
import { EditHeader } from '../components/FormHeader'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { DogForm, NEW_DOG } from '../forms/DogForm'
import { deleteOnce } from '../forms/deleteOnce'
import { saveOver } from '../forms/edits'
import { itemBody, ItemForm, type ItemFormHandle, newItemKey } from '../forms/ItemForm'
import { hasDraft } from '../forms/useDraft'
import { FormProblem, useSubmit } from '../forms/useSubmit'
import { type Theme, theme } from '../theme'
import type { CareEvent, CareItem, DocumentInfo, Dog } from '../types'
import { reloadShown, useLoad } from '../useLoad'
import { count, repeatText } from '../words'
import { ArchiveOrDelete, setArchived } from './ArchiveOrDelete'

export function Settings() {
  const dogs = useLoad<Dog[]>('/dogs')
  const items = useLoad<CareItem[]>('/care-items')
  const archived = useLoad<Dog[]>('/dogs?archived=true')
  const message = useMessage()
  const failed = [dogs, items, archived].find((each) => each.error)
  const loaded = dogs.data && items.data && archived.data

  return (
    <>
      <EditHeader title="Settings" backTo="/" backLabel="Back to Today" />
      <div className="settings">
        {failed && <LoadError error={failed.error!} reload={failed.reload} />}
        {loaded && (
          <>
            {dogs.data!.map((dog) => (
              <DogItems
                key={dog.id}
                dog={dog}
                items={items.data!.filter((item) => item.dog_id === dog.id && item.active)}
                onAdded={(item) => {
                  message.show(`Added ${item.name}`)
                  void items.reload()
                }}
              />
            ))}
            <Reveal label="Add a dog" draftKey={NEW_DOG}>
              {(close) => (
                <DogForm
                  inSettings
                  onCancel={close}
                  onSaved={(dog) => {
                    message.show(`Added ${dog.name}`)
                    // Closed before the reload, so that there is no form left to send twice.
                    close()
                    // All of it: until now there may have been only archived dogs.
                    void reloadShown()
                  }}
                />
              )}
            </Reveal>
            <NotTracked dogs={dogs.data!} items={items.data!} reload={items.reload} />
            <Archived dogs={archived.data!} />
          </>
        )}
        <ThemeChoice />
      </div>
    </>
  )
}

/** What an item is, for its row in the dog's list. Most are vaccines, so those say nothing. */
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

function DogItems({
  dog,
  items,
  onAdded,
}: {
  dog: Dog
  items: CareItem[]
  onAdded(item: CareItem): void
}) {
  return (
    <section className="settings-part" aria-labelledby={`dog-${dog.id}`}>
      <div className="dog-title">
        <DogFace name={dog.name} size={44} />
        <h2 id={`dog-${dog.id}`}>{dog.name}</h2>
        <Link to={`/settings/dogs/${dog.id}`}>
          Edit <span className="visually-hidden">{dog.name}</span>
        </Link>
      </div>
      <Reveal
        label={
          <>
            Add a vaccine or med <span className="visually-hidden">for {dog.name}</span>
          </>
        }
        draftKey={newItemKey(dog.id)}
        rows={items.map((item) => (
          <li key={item.id}>
            <ItemLink item={item}>{about(item)}</ItemLink>
          </li>
        ))}
      >
        {(close) => (
          <ItemForm
            dogId={dog.id}
            inSettings
            onCancel={close}
            onSaved={(item) => {
              onAdded(item)
              close()
            }}
          />
        )}
      </Reveal>
    </section>
  )
}

/**
 * A button that opens a form in its place, and takes focus back when the form closes. The form
 * is given `close` for its Cancel button. It starts open if something typed into the form is
 * waiting under `draftKey`, as after signing in again. With `rows`, the button is the last row of
 * a card that has them, and the form comes under that card.
 */
function Reveal({
  label,
  draftKey,
  rows,
  children,
}: {
  label: ReactNode
  draftKey: string
  rows?: ReactNode[]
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
      {rows && (hasRows || opener) ? (
        <div className="row-card">
          {hasRows && <ul className="rows">{rows}</ul>}
          {opener}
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

function NotTracked({
  dogs,
  items,
  reload,
}: {
  dogs: Dog[]
  items: CareItem[]
  reload(): Promise<unknown>
}) {
  const message = useMessage()
  const submit = useSubmit()
  const [restored, setRestored] = useState<number | null>(null)
  const inactive = items.filter((item) => !item.active)

  // Its button goes with its row, so focus follows it back to the dog's list.
  useEffect(() => {
    if (restored !== null) document.querySelector<HTMLElement>(`[data-item="${restored}"]`)?.focus()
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
            <ItemLink item={item}>For {dogs.find((dog) => dog.id === item.dog_id)?.name}</ItemLink>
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

/** The dogs that are out of sight. Opening one leads to deleting it. */
function Archived({ dogs }: { dogs: Dog[] }) {
  const message = useMessage()
  const submit = useSubmit()
  const [restored, setRestored] = useState<number | null>(null)

  // Its button goes with its row, so focus follows the dog to where it is now.
  useEffect(() => {
    if (restored === null) return
    document.querySelector<HTMLElement>(`a[href="/settings/dogs/${restored}"]`)?.focus()
  }, [restored])

  function restore({ id, name }: Dog) {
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

  if (dogs.length === 0) return null
  return (
    <section ref={submit.ref} className="settings-part" aria-labelledby="archived">
      <h2 id="archived">Archived</h2>
      <FormProblem submit={submit} />
      <ul className="rows row-card">
        {dogs.map((dog) => (
          <li key={dog.id} className="with-button">
            <Link to={`/settings/dogs/${dog.id}`} className="row-link item-link">
              <span className="name-and-status">
                <strong>{dog.name}</strong> <span className="muted">{dog.breed}</span>
              </span>
              <Chevron />
            </Link>
            <button
              type="button"
              className="button secondary"
              aria-describedby={`archived-${dog.id}`}
              disabled={submit.blocked}
              onClick={() => restore(dog)}
            >
              Restore
            </button>
            <span id={`archived-${dog.id}`} hidden>
              {dog.name}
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

export function EditDog() {
  const { id } = useParams()
  const { data, error, reload } = useLoad<Dog>(`/dogs/${id}`)
  const navigate = useNavigate()
  const message = useMessage()

  function leave(text: string) {
    message.show(text)
    navigate('/settings')
    // Which dogs there are decides whether the other screens can be opened.
    void reloadShown()
  }

  return (
    <>
      <EditHeader
        title={data ? `Edit ${data.name}` : 'Edit dog'}
        note={data?.archived ? 'In the archive' : undefined}
        backTo="/settings"
        backLabel="Back to Settings"
      />
      {error && <LoadError error={error} reload={reload} />}
      {data && (
        <>
          <DogForm key={data.id} dog={data} onSaved={(dog) => leave(`Saved ${dog.name}`)} />
          <ArchiveOrDelete dog={data} reload={reload} onDone={leave} />
        </>
      )}
    </>
  )
}

export function EditItem() {
  const { id } = useParams()
  const { data, error, reload } = useLoad<CareItem>(`/care-items/${id}`)
  // Both dogs can have one by this name. The form works without knowing whose it is.
  const dogs = useLoad<Dog[]>('/dogs')
  const dog = dogs.data?.find((each) => each.id === data?.dog_id)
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
        note={dog && `For ${dog.name}`}
        backTo="/settings"
        backLabel="Back to Settings"
      />
      {error && <LoadError error={error} reload={reload} />}
      {data && (
        <>
          <ItemForm
            ref={form}
            key={data.id}
            dogId={data.dog_id}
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
