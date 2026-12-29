import type { Pet, Species } from './types'

/** With this many there is a row of faces to choose from, and Settings folds each pet's card. */
export const isMany = (pets: unknown[]) => pets.length >= 3

/** The colors a pet can have, as they are stored and as they are called. tokens.css has the looks. */
export const COLORS = [
  ['orange', 'Orange'],
  ['tan', 'Tan'],
  ['gold', 'Gold'],
  ['blue', 'Blue'],
  ['mauve', 'Mauve'],
  ['gray', 'Gray'],
] as const

export type Color = (typeof COLORS)[number][0]

/** Four pets have a face of their own. Nothing in the app says so. */
const OWN: Record<string, { species: Species; color: Color }> = {
  takumi: { species: 'dog', color: 'orange' },
  enzo: { species: 'dog', color: 'tan' },
  mozzie: { species: 'cat', color: 'blue' },
  aston: { species: 'cat', color: 'gold' },
}

type Named = Pick<Pet, 'name' | 'species'>

/** The name of the face that this pet has for itself, if it has one. */
export function ownFace({ name, species }: Named) {
  const key = name.trim().toLowerCase()
  return Object.hasOwn(OWN, key) && OWN[key].species === species
    ? (key as 'takumi' | 'enzo' | 'mozzie' | 'aston')
    : null
}

/**
 * The color a new pet gets if none is picked: the one that goes with its own face, or else the
 * first of those that the fewest others have.
 */
export function suggestColor(pet: Named, others: Pick<Pet, 'color'>[]): Color {
  const own = ownFace(pet)
  if (own) return OWN[own].color
  const used = (color: Color) => others.filter((each) => each.color === color).length
  const fewest = Math.min(...COLORS.map(([color]) => used(color)))
  return COLORS.find(([color]) => used(color) === fewest)![0]
}
