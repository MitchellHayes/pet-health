import { DogFace } from './DogFace'

/** Which dog something is for. */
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
          <DogFace name={dog.name} size={40} />
          {dog.name}
        </button>
      ))}
    </div>
  )
}
