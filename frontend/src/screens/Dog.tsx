import { Link, Navigate, useParams } from 'react-router'

import { DogFace } from '../components/DogFace'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { age } from '../dates'
import type {
  CareEvent,
  CareItem,
  DocumentInfo,
  Dog as DogRecord,
  Today,
  Visit,
  Weight,
} from '../types'
import { useLoad } from '../useLoad'
import { currentText } from '../words'
import { History } from './dog/History'
import { Meds } from './dog/Meds'
import { OtherPaperwork } from './dog/OtherPaperwork'
import { Vaccines } from './dog/Vaccines'
import { WeightSection } from './dog/WeightSection'
import { SeeDogs } from './Missing'

/** `/dogs` has no screen of its own. */
export function FirstDog() {
  const { data, error, reload } = useLoad<DogRecord[]>('/dogs')
  if (data?.[0]) return <Navigate to={`/dogs/${data[0].id}`} replace />
  if (!error) return null
  return (
    <>
      <Heading title="Dogs" />
      <LoadError error={error} reload={reload} offersProof />
    </>
  )
}

/** A dog's profile: its shots, its weight, its meds, and everything that was logged. */
export function Dog() {
  const { id } = useParams()
  const dogs = useLoad<DogRecord[]>('/dogs')
  const dog = dogs.data?.find((each) => String(each.id) === id)
  const ofDog = (path: string) => (dog ? `${path}?dog_id=${dog.id}` : null)
  const today = useLoad<Today>('/today')
  const items = useLoad<CareItem[]>(ofDog('/care-items'))
  const events = useLoad<CareEvent[]>(ofDog('/care-events'))
  const visits = useLoad<Visit[]>(ofDog('/visits'))
  const weights = useLoad<Weight[]>(ofDog('/weights'))
  const documents = useLoad<DocumentInfo[]>(ofDog('/documents'))
  const all = [dogs, today, items, events, visits, weights, documents]
  const error = all.find((each) => each.error)?.error

  async function reload() {
    const answers = await Promise.all(all.filter((each) => each.error).map((each) => each.reload()))
    return answers.includes(undefined) ? undefined : answers
  }

  if (!dogs.data && !dogs.error) return null
  if (dogs.data && !dog) {
    return (
      <>
        <Heading title="That dog no longer exists" />
        <SeeDogs />
      </>
    )
  }

  const born = dog && today.data && age(dog.birth_date, dog.birth_date_is_estimate, today.data.today)
  // Missing for a dog that was added while the screen was loading.
  const counts = today.data?.dogs.find((each) => each.id === dog?.id)
  // All or nothing, because a list with something missing would look complete.
  const isLoaded = all.every((each) => each.data)

  return (
    <>
      <header className="dog-header">
        <div className="lead">
          <div className="lead-words">
            <Names dogs={dogs.data ?? []} shown={dog} />
            {dog && (
              <p>
                {dog.breed}, {dog.sex}
                {born && `, ${born.charAt(0).toLowerCase()}${born.slice(1)}`}
              </p>
            )}
          </div>
          {dog && <DogFace name={dog.name} size={92} />}
        </div>
      </header>
      <div className="profile">
        {error && <LoadError error={error} reload={reload} offersProof />}
        {dog && isLoaded && (
          <>
            <Vaccines
              dogId={dog.id}
              current={counts && currentText(counts.shots_ok, counts.shots_total)}
              items={items.data!}
              today={today.data!.today}
            />
            <WeightSection
              key={dog.id}
              dogId={dog.id}
              name={dog.name}
              weights={weights.data!}
              today={today.data!.today}
            />
            <Meds items={items.data!} today={today.data!} />
            <History items={items.data!} events={events.data!} visits={visits.data!} today={today.data!.today} />
            <OtherPaperwork documents={documents.data!.filter((each) => each.uses === 0)} />
          </>
        )}
      </div>
    </>
  )
}

/** The dog's name as the heading, among links to the others. They keep their order on every page. */
function Names({ dogs, shown }: { dogs: DogRecord[]; shown?: DogRecord }) {
  // The key is always the same, so that the heading isn't rebuilt when the dogs arrive or change.
  const heading = <Heading key="heading" title={shown?.name ?? 'Dogs'} />
  const isChoice = shown !== undefined && dogs.length > 1
  return (
    <div
      className="dog-names"
      role={isChoice ? 'navigation' : undefined}
      aria-label={isChoice ? 'Choose a dog' : undefined}
    >
      {isChoice
        ? dogs.map((each) =>
            each === shown ? (
              heading
            ) : (
              <Link key={each.id} to={`/dogs/${each.id}`} aria-label={`Switch to ${each.name}`}>
                {each.name}
              </Link>
            ),
          )
        : [heading]}
    </div>
  )
}
