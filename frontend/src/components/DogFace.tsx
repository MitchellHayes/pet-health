import type { ReactNode } from 'react'

/** The drawings from the mockups, chosen by name. */
const DRAWINGS: Record<string, ReactNode> = {
  Takumi: (
    <>
      <path d="M17 48 L21 10 L47 28Z M83 48 L79 10 L53 28Z" fill="#D97B2B" />
      <path d="M24 34 L26 19 L37 28Z M76 34 L74 19 L63 28Z" fill="#FFE7CC" />
      <ellipse cx="50" cy="55" rx="35" ry="32" fill="#E58E3C" />
      <path d="M17 62 Q30 52 42 58 Q50 46 58 58 Q70 52 83 62 Q77 87 50 87 Q23 87 17 62Z" fill="#FFF4E6" />
      <circle cx="37" cy="41" r="3.5" fill="#FFF4E6" />
      <circle cx="63" cy="41" r="3.5" fill="#FFF4E6" />
      <circle cx="37" cy="53" r="4" fill="#2A1A12" />
      <circle cx="63" cy="53" r="4" fill="#2A1A12" />
      <ellipse cx="50" cy="65" rx="5.5" ry="4" fill="#2A1A12" />
      <path d="M50 69 V73 M41 72 Q45 78 50 73 Q55 78 59 72" fill="none" stroke="#2A1A12" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  Enzo: (
    <>
      <path d="M26 24 Q50 8 74 24 Q84 50 74 72 Q64 90 50 90 Q36 90 26 72 Q16 50 26 24Z" fill="var(--enzo-face)" />
      <path d="M29 21 Q12 14 7 32 Q6 47 16 52 Q26 42 34 27Z M71 21 Q88 14 93 32 Q94 47 84 52 Q74 42 66 27Z" fill="var(--enzo-ears)" />
      <ellipse cx="50" cy="69" rx="18" ry="16" fill="var(--enzo-muzzle)" />
      <path d="M44 27 Q46 33 43 37 M56 27 Q54 33 57 37" fill="none" stroke="var(--enzo-ears)" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="37" cy="49" r="5" fill="#1C100B" />
      <circle cx="63" cy="49" r="5" fill="#1C100B" />
      <circle cx="38.5" cy="47.5" r="1.5" fill="#FFFFFF" />
      <circle cx="64.5" cy="47.5" r="1.5" fill="#FFFFFF" />
      <ellipse cx="50" cy="62" rx="7" ry="5" fill="#1C100B" />
      <path d="M50 67 V73 M42 75 Q50 79 58 75" fill="none" stroke="#1C100B" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
}

/** A dog's picture, or its first letter. It is decoration: the name belongs next to it. */
export function DogFace({ name, size }: { name: string; size: number }) {
  const drawing = Object.hasOwn(DRAWINGS, name) ? DRAWINGS[name] : undefined
  return (
    <svg className="dog-face" width={size} height={size} viewBox="4 4 92 92" aria-hidden="true">
      {drawing ?? (
        <>
          <circle className="letter-back" cx="50" cy="50" r="46" />
          <text className="letter" x="50" y="52" textAnchor="middle" dominantBaseline="middle">
            {[...name][0]?.toUpperCase()}
          </text>
        </>
      )}
    </svg>
  )
}
