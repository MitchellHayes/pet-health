import { DogFace } from './DogFace'

/** Which dog something is for. With only one there is nothing to choose. */
export function DogPicker({
  dogs,
  value,
  disabled,
  onChange,
}: {
  dogs: { id: number; name: string }[]
  value: number
  disabled?: boolean
  onChange(id: number): void
}) {
  if (dogs.length < 2) return null
  return (
    <div role="group" aria-label="Dog" className="dog-picker">
      {dogs.map((dog) => (
        <button
          key={dog.id}
          type="button"
          aria-pressed={dog.id === value}
          disabled={disabled}
          onClick={() => onChange(dog.id)}
        >
          <span className="disc" data-dog={dog.name}>
            <DogFace name={dog.name} size={80} />
          </span>
          {dog.name}
        </button>
      ))}
    </div>
  )
}
