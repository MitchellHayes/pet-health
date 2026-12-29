import { PetFace } from './PetFace'

/** Which pet something is for. With only one there is nothing to choose. */
export function PetPicker({
  pets,
  value,
  disabled,
  onChange,
}: {
  pets: { id: number; name: string }[]
  value: number
  disabled?: boolean
  onChange(id: number): void
}) {
  if (pets.length < 2) return null
  return (
    <div role="group" aria-label="Pet" className="pet-picker">
      {pets.map((pet) => (
        <button
          key={pet.id}
          type="button"
          aria-pressed={pet.id === value}
          disabled={disabled}
          onClick={() => onChange(pet.id)}
        >
          <span className="disc" data-pet={pet.name}>
            <PetFace name={pet.name} size={80} />
          </span>
          {pet.name}
        </button>
      ))}
    </div>
  )
}
