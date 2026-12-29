/** The API's answers, with its field names. Dates are written YYYY-MM-DD. */

export type Kind = 'shot' | 'med'
export type Unit = 'day' | 'week' | 'month' | 'year'
export type Status = 'overdue' | 'due_soon' | 'current' | 'date_needed' | 'not_given'

export type Species = 'dog' | 'cat'

export type Pet = {
  id: number
  name: string
  species: Species
  /** The name of a color. */
  color: string
  sex: 'female' | 'male'
  /** Empty if there is none. */
  breed: string
  birth_date: string | null
  birth_date_is_estimate: boolean
  photo_document_id: number | null
  /** Whether it is out of sight, with everything it has. */
  archived: boolean
}

export type CareEvent = {
  id: number
  care_item_id: number
  given_on: string
  next_due_as_printed: string | null
  product: string | null
  lot_number: string | null
  tag_number: string | null
  duration_label: string | null
  clinic: string | null
  notes: string | null
  document_id: number | null
  document: DocumentInfo | null
  created_by: string
  created_at: string
}

export type CareItem = {
  id: number
  pet_id: number
  kind: Kind
  name: string
  initial_next_due: string | null
  next_due: string | null
  repeat_every: number | null
  repeat_unit: Unit | null
  is_rabies: boolean
  active: boolean
  status: Status
  /** Every event from the latest day it was given. Empty if it never was. */
  latest_events: CareEvent[]
}

export type Visit = {
  id: number
  pet_id: number
  visited_on: string
  clinic: string | null
  reason: string | null
  notes: string | null
  document_id: number | null
  document: DocumentInfo | null
}

export type Weight = {
  id: number
  pet_id: number
  weighed_on: string
  weight_lb: number
}

/** One row on Today. A med that several pets share has one row with an item for each. */
export type Entry = {
  /** Of all its pets: a dog and a cat never share a row. */
  species: Species
  kind: Kind
  name: string
  due: string | null
  /** Days from today until it is due: negative when overdue, null with no due date. */
  days: number | null
  items: {
    id: number
    pet_id: number
    pet_name: string
    suggested_next_due: string | null
    /** Whether there is already an event dated today. All of an entry's items agree. */
    given_today: boolean
    /** The last one added on the latest day it was given, or null if it never was. */
    latest_event_id: number | null
  }[]
}

/** How a vaccine shows on its pet's tile. `missing` is one with no record or no due date. */
export type Standing = 'current' | 'overdue' | 'missing'

export type Today = {
  today: string
  headline: string
  /** The words at the end of the headline to color, if one thing is overdue. */
  headline_late: string | null
  /** The line under the headline, if nothing needs doing yet. */
  headline_next: string | null
  pets: {
    id: number
    name: string
    species: Species
    color: string
    breed: string
    shots_ok: number
    shots_total: number
    /** One for each vaccine, sorted. As many are current as `shots_ok` says. */
    vaccines: Standing[]
  }[]
  overdue: Entry[]
  needs_date: Entry[]
  upcoming: Entry[]
  next_later: Entry | null
}

/** One vaccine in the proof, with every event from the latest day it was given. */
export type ProofVaccine = {
  item_id: number
  name: string
  is_rabies: boolean
  next_due: string | null
  status: Status
  events: (Pick<CareEvent, 'id' | 'given_on' | 'next_due_as_printed' | 'document'> & {
    /** Always null unless it is for rabies. */
    tag_number: string | null
  })[]
}

export type Proof = {
  pet: Omit<Pet, 'photo_document_id' | 'archived'>
  /** The time zone the pets live in, and the day it was there when the server answered. */
  tz: string
  today: string
  /** Rabies first. */
  vaccines: ProofVaccine[]
}

/** An uploaded photo or PDF. Several records may share one. */
export type DocumentInfo = {
  id: number
  pet_id: number
  original_name: string
  mime_type: string
  size: number
  sha256: string
  /** How many pages it has, and how many of the first ones have a picture. */
  pages: number
  images: number
  /** Whether it was kept after its record was deleted. */
  kept: boolean
  /** How many records have it. */
  uses: number
  created_at: string
}
