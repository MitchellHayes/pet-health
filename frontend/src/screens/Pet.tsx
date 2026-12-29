import { Navigate, useParams } from 'react-router'

import { PetFace } from '../components/PetFace'
import { PetNames } from '../components/PetNames'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { age } from '../dates'
import type {
  CareEvent,
  CareItem,
  DocumentInfo,
  Pet as PetRecord,
  Today,
  Visit,
  Weight,
} from '../types'
import { isMany } from '../pets'
import { together, useLoad } from '../useLoad'
import { breedOf, currentText } from '../words'
import { Meds } from './pet/Meds'
import { OtherPaperwork } from './pet/OtherPaperwork'
import { RecentHistory } from './pet/RecentHistory'
import { Vaccines } from './pet/Vaccines'
import { WeightSection } from './pet/WeightSection'
import { SeePets } from './Missing'

/** `/pets` has no screen of its own. */
export function FirstPet() {
  const { data, error, reload } = useLoad<PetRecord[]>('/pets')
  if (data?.[0]) return <Navigate to={`/pets/${data[0].id}`} replace />
  if (!error) return null
  return (
    <>
      <Heading title="Pets" />
      <LoadError error={error} reload={reload} offersProof />
    </>
  )
}

/** A pet's profile: its shots, its weight, its meds, and everything that was logged. */
export function Pet() {
  const { id } = useParams()
  const pets = useLoad<PetRecord[]>('/pets')
  const pet = pets.data?.find((each) => String(each.id) === id)
  const ofPet = (path: string) => (pet ? `${path}?pet_id=${pet.id}` : null)
  const today = useLoad<Today>('/today')
  const items = useLoad<CareItem[]>(ofPet('/care-items'))
  const events = useLoad<CareEvent[]>(ofPet('/care-events'))
  const visits = useLoad<Visit[]>(ofPet('/visits'))
  const weights = useLoad<Weight[]>(ofPet('/weights'))
  const documents = useLoad<DocumentInfo[]>(ofPet('/documents'))
  const { isLoaded, error, reload } = together([pets, today, items, events, visits, weights, documents])

  if (!pets.data && !pets.error) return null
  if (pets.data && !pet) {
    return (
      <>
        <Heading title="That pet no longer exists" />
        <SeePets />
      </>
    )
  }

  const born = pet && today.data && age(pet.birth_date, pet.birth_date_is_estimate, today.data.today)
  // Missing for a pet that was added while the screen was loading.
  const counts = today.data?.pets.find((each) => each.id === pet?.id)

  return (
    <>
      <header className="pet-header">
        <div className="lead">
          <div className="lead-words">
            <PetNames
              pets={pets.data ?? []}
              shown={pet}
              fallback="Pets"
              path={(each) => `/pets/${each}`}
            />
            {pet && (
              <p>
                {breedOf(pet)}, {pet.sex}
                {born && `, ${born.charAt(0).toLowerCase()}${born.slice(1)}`}
              </p>
            )}
          </div>
          {pet && !isMany(pets.data ?? []) && <PetFace pet={pet} size={92} />}
        </div>
      </header>
      <div className="profile">
        {error && <LoadError error={error} reload={reload} offersProof />}
        {pet && isLoaded && (
          <>
            <Vaccines
              petId={pet.id}
              current={counts && currentText(counts.shots_ok, counts.shots_total)}
              items={items.data!}
              today={today.data!.today}
            />
            <WeightSection
              key={pet.id}
              petId={pet.id}
              name={pet.name}
              color={pet.color}
              weights={weights.data!}
              today={today.data!.today}
            />
            <Meds items={items.data!} today={today.data!} />
            <RecentHistory
              petId={pet.id}
              items={items.data!}
              events={events.data!}
              visits={visits.data!}
              today={today.data!.today}
            />
            <OtherPaperwork documents={documents.data!.filter((each) => each.uses === 0)} />
          </>
        )}
      </div>
    </>
  )
}
