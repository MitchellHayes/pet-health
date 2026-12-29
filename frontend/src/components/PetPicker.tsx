import { isMany } from '../pets'
import { Face, type Faced, FaceRow } from './FaceRow'
import { PetFace } from './PetFace'

/** Which pet something is for. With only one there is nothing to choose. */
export function PetPicker({
  pets,
  value,
  disabled,
  onChange,
}: {
  pets: Faced[]
  value: number
  disabled?: boolean
  onChange(id: number): void
}) {
  if (pets.length < 2) return null
  const hasRow = isMany(pets)
  const buttons = pets.map((pet) => (
    <button
      key={pet.id}
      type="button"
      aria-pressed={pet.id === value}
      disabled={disabled}
      onClick={() => onChange(pet.id)}
    >
      {hasRow ? (
        <Face pet={pet} />
      ) : (
        <>
          <span className="disc" data-color={pet.color}>
            <PetFace pet={pet} size={80} />
          </span>
          {pet.name}
        </>
      )}
    </button>
  ))
  return (
    <div role="group" aria-label="Pet" className={hasRow ? undefined : 'pet-picker'}>
      {hasRow ? <FaceRow chosen={value}>{buttons}</FaceRow> : buttons}
    </div>
  )
}
