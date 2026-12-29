import type { DocumentInfo, Pet, Proof } from './types'

/**
 * Proof that was saved on the phone when there were only dogs, as it would be now. The phone can
 * have nothing else until this version has saved its own, which needs a connection.
 *
 * It can go once every phone has done so.
 */

type OlderDog = Omit<Pet, 'species' | 'color'>
type OlderFile = Omit<DocumentInfo, 'pet_id'> & { dog_id: number }

/** The colors that the app gave them then, by name. */
const COLORS: Record<string, string> = { Takumi: 'orange', Enzo: 'tan' }

const petOf = <D extends { name: string }>(dog: D) => ({
  ...dog,
  species: 'dog' as const,
  color: Object.hasOwn(COLORS, dog.name) ? COLORS[dog.name] : 'gray',
})

/** The copy's list, with its dogs as pets. One that has pets is left as it is. */
export function newerList<M extends { pets: Pet[] }>(found: M | (Omit<M, 'pets'> & { dogs: OlderDog[] })): M {
  if (!('dogs' in found)) return found
  const { dogs, ...rest } = found
  return { ...rest, pets: dogs.map(petOf) } as unknown as M
}

/** The same for one proof. */
export function newerProof(found: Proof | (Omit<Proof, 'pet'> & { dog: Omit<Proof['pet'], 'species' | 'color'> })): Proof {
  if (!('dog' in found)) return found
  const { dog, ...rest } = found
  const fileOf = (file: DocumentInfo | null): DocumentInfo | null => {
    if (!file) return null
    const { dog_id: pet_id, ...others } = file as unknown as OlderFile
    return { ...others, pet_id }
  }
  return {
    ...rest,
    pet: petOf(dog),
    vaccines: rest.vaccines.map((vaccine) => ({
      ...vaccine,
      events: vaccine.events.map((event) => ({ ...event, document: fileOf(event.document) })),
    })),
  }
}

/** Where the older copy has the same file. */
export const olderPath = (path: string) => path.replace(/^\/pets\//, '/dogs/')
