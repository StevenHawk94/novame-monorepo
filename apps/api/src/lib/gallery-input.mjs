import { photoUUID } from './burrow-photo.mjs'

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
export function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = new Date(value + 'T12:00:00Z')
  return Number.isFinite(+day) && day.toISOString().slice(0, 10) === value
}
function validPresentation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Object.keys(value)
  if (keys.length === 1 && value.hidden === true) return true
  if (!keys.length || keys.some(k => k !== 'crop' && k !== 'ratio')) return false
  if ('ratio' in value && ![null,9/16,3/4,4/5,1,4/3,16/9].includes(value.ratio)) return false
  if (!('crop' in value)) return true
  const c = value.crop
  return !!c && Object.keys(c).length === 3 && [c.x,c.y,c.zoom].every(Number.isFinite) &&
    c.zoom >= 1 && c.zoom <= 5 && Math.abs(c.x) <= 8192 && Math.abs(c.y) <= 8192
}
export function validGalleryInput(input) {
  if (!input || !photoUUID(input.owner)) return false
  if (input.action === 'removed') return Array.isArray(input.ids) && input.ids.length <= 100 && input.ids.every(photoUUID)
  if (typeof input.generation !== 'string' || !input.generation || input.generation.length > 128) return false
  switch (input.action) {
    case 'list': return ['before','after'].every(key => !input[key] && !input[key+'Id'] ||
      photoUUID(input[key+'Id']) && typeof input[key] === 'string' && Number.isFinite(Date.parse(input[key])))
    case 'setup': return input.dates && Object.keys(input.dates).length === 3 &&
      ['anniversary','birthdayLow','birthdayHigh'].every(key => calendarDate(input.dates[key]))
    case 'date': return (photoUUID(input.key) || ['anniversary','birthdayLow','birthdayHigh'].includes(input.key)) && calendarDate(input.date?.day) &&
      typeof input.date.label === 'string' && input.date.label.trim() === input.date.label && input.date.label.length > 0 &&
      input.date.label.length <= 120 && [...segmenter.segment(input.date.label)].length <= 15
    case 'photoDate': return photoUUID(input.id) && photoUUID(input.key) && calendarDate(input.taken) && input.taken.slice(0,4)!=='0000'
    case 'photoStyle': return photoUUID(input.id) && photoUUID(input.key) && validPresentation(input.patch)
    case 'handoff': case 'reserve': return photoUUID(input.id) && /^[0-9a-f]{64}$/.test(input.fingerprint) && calendarDate(input.taken) &&
      [input.width,input.height].every(n => Number.isInteger(n) && n >= 1 && n <= 1600)
    case 'read': case 'commit': return photoUUID(input.id)
    default: return false
  }
}
