import type { ReactNode } from 'react'

/**
 * The drawings of the pets, each in a box from 6, 4 that is 88 wide. What is lighter in the dark, to
 * show on black, is a color in tokens.css.
 */
export const DRAWINGS = {
  /** Filled with the color of whoever has it, which is on an element around it. */
  dog: (
    <>
      <path d="M27 23 Q50 8 73 23 Q84 48 75 70 Q66 89 50 89 Q34 89 25 70 Q16 48 27 23Z" fill="var(--coat)" />
      <path d="M30 20 Q12 17 9 38 Q9 58 18 61 Q27 48 35 25Z M70 20 Q88 17 91 38 Q91 58 82 61 Q73 48 65 25Z" fill="var(--shade)" />
      <path d="M50 21 Q56 40 52 55 H48 Q44 40 50 21Z" fill="var(--muzzle)" />
      <ellipse cx="50" cy="69" rx="18" ry="16" fill="var(--muzzle)" />
      <circle cx="37" cy="49" r="4.5" fill="#1D1713" />
      <circle cx="63" cy="49" r="4.5" fill="#1D1713" />
      <ellipse cx="50" cy="62" rx="6.5" ry="4.7" fill="#1D1713" />
      <path d="M50 67 V72 M42 74 Q46 79 50 73 Q54 79 58 74" fill="none" stroke="#1D1713" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  cat: (
    <>
      <path d="M15 54 L17 14 Q18 8 23 11 L47 31Z M85 54 L83 14 Q82 8 77 11 L53 31Z" fill="var(--shade)" />
      <path d="M23 38 L24 22 L36 31Z M77 38 L76 22 L64 31Z" fill="var(--muzzle)" />
      <ellipse cx="50" cy="57" rx="37" ry="30" fill="var(--coat)" />
      <ellipse cx="43.5" cy="70" rx="9.5" ry="8" fill="var(--muzzle)" />
      <ellipse cx="56.5" cy="70" rx="9.5" ry="8" fill="var(--muzzle)" />
      <path d="M19 63 H28 M20.5 70 L28.5 69 M81 63 H72 M79.5 70 L71.5 69" stroke="var(--shade)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="33" cy="54" r="4.5" fill="#1D1713" />
      <circle cx="67" cy="54" r="4.5" fill="#1D1713" />
      <path d="M46.5 62 H53.5 L50 65.500Z" fill="#1D1713" stroke="#1D1713" strokeWidth="2" strokeLinejoin="round" />
      <path d="M50 66 V70 M42 72 Q46 77 50 71 Q54 77 58 72" fill="none" stroke="#1D1713" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  /** With snow on her nose. */
  takumi: (
    <>
      <path d="M17 50 L20 18 Q22 10 29 15 L48 32Z M83 50 L80 18 Q78 10 71 15 L52 32Z" fill="#B96A2E" />
      <path d="M24 37 L26 22 Q27.5 18.5 31 22 L40 31Z M76 37 L74 22 Q72.5 18.5 69 22 L60 31Z" fill="#E3BFAE" />
      <ellipse cx="50" cy="56" rx="35" ry="32" fill="#D28240" />
      <path d="M50 26 V36" stroke="#B0652B" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16 63 Q26 55 37 62 Q41 52 50 52 Q59 52 63 62 Q74 55 84 63 Q78 88 50 88 Q22 88 16 63Z" fill="#FBEBD6" />
      <ellipse cx="36" cy="42" rx="4.2" ry="2.7" fill="#E3A468" />
      <ellipse cx="64" cy="42" rx="4.2" ry="2.7" fill="#E3A468" />
      <ellipse cx="36" cy="52" rx="4.6" ry="4.8" fill="#1F140E" />
      <ellipse cx="64" cy="52" rx="4.6" ry="4.8" fill="#1F140E" />
      <circle cx="37.6" cy="50.2" r="1.5" fill="#FFFFFF" />
      <circle cx="65.6" cy="50.2" r="1.5" fill="#FFFFFF" />
      <ellipse cx="50" cy="63.5" rx="6.2" ry="4.7" fill="#1F140E" />
      <circle cx="51.5" cy="60.8" r="1.5" fill="#FFFFFF" />
      <circle cx="48" cy="61.5" r="0.9" fill="#FFFFFF" />
      <path d="M50 68 V71.5 M41 71 Q45 77.5 50 72 Q55 77.5 59 71" fill="none" stroke="#1F140E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  /** With uneven, folded ears. */
  enzo: (
    <>
      <path d="M30 68 Q27 79 31 84 Q50 93 69 84 Q73 79 70 68Z" fill="var(--enzo-collar)" />
      <circle cx="50" cy="87.5" r="4" fill="#E0B23E" stroke="#B98A22" strokeWidth="1" />
      <path d="M30 33 Q22 14 11 20 Q5 25 8 38 Q14 41 19 36 Q25 40 28 46Z" fill="var(--enzo-ears)" />
      <path d="M70 33 Q80 16 90 23 Q95 30 91 45 Q86 47 82 40 Q76 41 72 46Z" fill="var(--enzo-ears)" />
      <path d="M27 32 Q21 21 14 24 Q19 28 19 36 Q24 38 27 42Z M73 32 Q80 23 87 27 Q82 31 82 40 Q76 40 73 42Z" fill="var(--enzo-folds)" />
      <path d="M50 18 Q74 18 77 42 Q78 58 68 72 Q62 82 50 82 Q38 82 32 72 Q22 58 23 42 Q26 18 50 18Z" fill="var(--enzo-coat)" />
      <path d="M50 52 Q64 52 66 66 Q65 81.5 50 81.5 Q35 81.5 34 66 Q36 52 50 52Z" fill="var(--enzo-muzzle)" />
      <path d="M43 24 Q46 29 43 35 M57 24 Q54 29 57 35 M35 34 Q39 31 42 35 M65 34 Q61 31 58 35" fill="none" stroke="var(--enzo-ears)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M47 40 Q50 38 53 40 L52 52 H48Z" fill="var(--enzo-snout)" opacity="0.55" />
      <circle cx="36" cy="46" r="5.2" fill="#1D120D" />
      <circle cx="64" cy="46" r="5.2" fill="#1D120D" />
      <circle cx="36" cy="46" r="3.7" fill="#7F7F72" />
      <circle cx="64" cy="46" r="3.7" fill="#7F7F72" />
      <circle cx="36" cy="46" r="2.7" fill="#120C09" />
      <path d="M30.6 43.5 Q36 38.5 41.4 43.5" fill="none" stroke="var(--enzo-coat)" strokeWidth="2.6" />
      <circle cx="64" cy="46" r="2.7" fill="#120C09" />
      <path d="M58.6 43.5 Q64 38.5 69.4 43.5" fill="none" stroke="var(--enzo-coat)" strokeWidth="2.6" />
      <circle cx="37.3" cy="44.5" r="1.2" fill="#FFFFFF" />
      <circle cx="65.3" cy="44.5" r="1.2" fill="#FFFFFF" />
      <path d="M42 60 Q50 55 58 60 Q58 67 50 68.5 Q42 67 42 60Z" fill="#2B2422" />
      <path d="M45 60.5 Q48 58.5 51 59.5" fill="none" stroke="#6F6663" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M50 69 V73 M40 75 Q45 78.5 50 74 Q55 78.5 60 75" fill="none" stroke="#1D120D" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  /** A tabby with half-closed eyes. */
  mozzie: (
    <>
      <path d="M20 66 Q10 92 50 92 Q90 92 80 66Z" fill="#FFFFFF" />
      <path d="M19 52 L17 14 Q18 10 22 13 L45 29Z M81 52 L83 14 Q82 10 78 13 L55 29Z" fill="#6B5644" />
      <path d="M24 38 L23 22 L36 31Z M76 38 L77 22 L64 31Z" fill="#E7A79B" />
      <path d="M50 25 Q86 25 86 55 Q86 84 50 84 Q14 84 14 55 Q14 25 50 25Z" fill="#93795F" />
      <ellipse cx="33" cy="52" rx="12" ry="11" fill="#B79A7C" />
      <ellipse cx="67" cy="52" rx="12" ry="11" fill="#B79A7C" />
      <path d="M34 39 L38 29 L44 38 L50 28 L56 38 L62 29 L66 39" fill="none" stroke="#40332A" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 54 L23 57 M16 64 L26 64 M20 73 L29 70 M85 54 L77 57 M84 64 L74 64 M80 73 L71 70" stroke="#40332A" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M50 45 Q54 54 58 60 H42 Q46 54 50 45Z" fill="#A97F58" />
      <path d="M50 62 Q60 61 66 69 Q66 83.5 50 83.8 Q34 83.5 34 69 Q40 61 50 62Z" fill="#FFFFFF" />
      <ellipse cx="34" cy="53" rx="7" ry="7.5" fill="#D3BE5A" />
      <ellipse cx="66" cy="53" rx="7" ry="7.5" fill="#D3BE5A" />
      <ellipse cx="34" cy="53" rx="3" ry="6.5" fill="#15110E" />
      <ellipse cx="66" cy="53" rx="3" ry="6.5" fill="#15110E" />
      <circle cx="35.5" cy="50" r="1.4" fill="#FFFFFF" />
      <circle cx="67.5" cy="50" r="1.4" fill="#FFFFFF" />
      <path d="M25.5 51.5 Q25.5 43 34 43 Q42.5 43 42.5 51.5 Q34 48.5 25.5 51.500Z" fill="#B79A7C" />
      <path d="M25.5 51.5 Q34 48.5 42.5 51.5" fill="none" stroke="#40332A" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M57.5 51.5 Q57.5 43 66 43 Q74.5 43 74.5 51.5 Q66 48.5 57.5 51.500Z" fill="#B79A7C" />
      <path d="M57.5 51.5 Q66 48.5 74.5 51.5" fill="none" stroke="#40332A" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M45 60.5 H55 L50 66.500Z" fill="#B5634F" stroke="#5B3226" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M50 67 V70 M43 74 Q47 73 50 70 Q53 73 57 74" fill="none" stroke="#15110E" strokeWidth="2" strokeLinecap="round" />
      <path d="M35 70 L9 66 M35 73 L10 77 M65 70 L91 66 M65 73 L90 77" stroke="#F2EDE6" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  /** A tuxedo cat, with an off-center blaze and a black chin. */
  aston: (
    <>
      <path d="M20 66 Q10 92 50 92 Q90 92 80 66Z" fill="#FFFFFF" />
      <path d="M19 52 L17 12 Q18 8 22 11 L45 29Z M81 52 L83 12 Q82 8 78 11 L55 29Z" fill="var(--aston-ears)" />
      <path d="M24 37 L23 20 L36 31Z M76 37 L77 20 L64 31Z" fill="var(--aston-inside)" />
      <path d="M50 25 Q86 25 86 55 Q86 84 50 84 Q14 84 14 55 Q14 25 50 25Z" fill="var(--aston-coat)" />
      <path d="M44 30 Q49 31 50 37 L55 58 Q55 62 50 62 Q43 62 43.5 57 L42.5 38 Q42 32 44 30Z" fill="#FFFFFF" />
      <ellipse cx="59.5" cy="69.5" rx="10" ry="8" fill="#FFFFFF" />
      <ellipse cx="44" cy="68.5" rx="6" ry="5" fill="#FFFFFF" />
      <path d="M41 84 Q41 76.5 50 76.5 Q59 76.5 59 84Z" fill="var(--aston-coat)" />
      <ellipse cx="34" cy="53" rx="7" ry="7.5" fill="#C6D891" />
      <ellipse cx="66" cy="53" rx="7" ry="7.5" fill="#C6D891" />
      <ellipse cx="34" cy="53" rx="3" ry="6.5" fill="#15110E" />
      <ellipse cx="66" cy="53" rx="3" ry="6.5" fill="#15110E" />
      <circle cx="35.5" cy="50" r="1.4" fill="#FFFFFF" />
      <circle cx="67.5" cy="50" r="1.4" fill="#FFFFFF" />
      <path d="M44.5 60 H55.5 L50 67Z" fill="#0E0F10" stroke="#0E0F10" strokeWidth="2" strokeLinejoin="round" />
      <path d="M50 67 V71 M41 73.5 Q46 77 50 71.5 Q54 77 60 73.5" fill="none" stroke="#0E0F10" strokeWidth="2" strokeLinecap="round" />
      <path d="M34 69 L9 65 M34 73 L10 77 M73 69 L91 66 M73 73 L90 77 M31 42 L25 29 M69 42 L75 29" stroke="var(--aston-whiskers)" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
} satisfies Record<string, ReactNode>
