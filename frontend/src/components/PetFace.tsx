import { ownFace } from '../pets'
import type { Pet } from '../types'
import { DRAWINGS } from './drawings'

/** A pet's picture. It is decoration: the name belongs next to it. */
export function PetFace({ pet, size }: { pet: Pick<Pet, 'name' | 'species' | 'color'>; size: number }) {
  return (
    <svg
      className="pet-face"
      data-color={pet.color}
      width={size}
      height={size}
      viewBox="6 4 88 88"
      aria-hidden="true"
    >
      {DRAWINGS[ownFace(pet) ?? pet.species]}
    </svg>
  )
}
