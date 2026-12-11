// Lengths, spans, years and powers of ten in words. Every one says a size: which way a date lies from today, or
// what a span is the span of, is for whoever asks to say

const raised = '⁰¹²³⁴⁵⁶⁷⁸⁹'

// A power of ten, to the nearest whole power
export function sayPower(power: number): string {
  const whole = Math.round(power)
  let digits = ''
  for (const digit of String(Math.abs(whole))) digits += raised[Number(digit)]
  return `10${whole < 0 ? '⁻' : ''}${digits}`
}

// A size rounded to so many figures: the figures as a whole number, and the power of ten its last one stands at
function rounded(value: number, figures: number): { digits: number; power: number } {
  let power = Math.floor(Math.log10(value)) - figures + 1
  let digits = Math.round(value / 10 ** power)
  // Rounding may carry into one figure more: 9.96 to two figures is 10
  if (digits >= 10 ** figures) {
    digits /= 10
    power += 1
  }
  return { digits, power }
}

// A whole number with a comma at every third digit
function grouped(whole: number): string {
  const text = String(whole)
  let said = ''
  for (let place = 0; place < text.length; place++) said += (place > 0 && (text.length - place) % 3 === 0 ? ',' : '') + text[place]
  return said
}

// Figures at a power of ten written out, with no noughts after a point
function written(digits: number, power: number): string {
  if (power >= 0) return grouped(digits * 10 ** power)
  const text = (digits / 10 ** -power).toFixed(-power)
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
}

const large = [
  [1e12, 'trillion'],
  [1e9, 'billion'],
  [1e6, 'million'],
] as const

// A thousand trillion has no everyday name, and a little past it a number no longer holds a count whole, so from
// there a count is said by its power of ten
const nameless = 1e15

// A count to so many figures: written out under a million, by its name to a thousand trillion, and by its power
// of ten past that, where one figure is all that is said
function count(value: number, figures: number): string {
  if (value === 0) return '0'
  const { digits, power } = rounded(value, figures)
  const size = digits * 10 ** power
  if (size >= nameless) {
    const one = rounded(value, 1)
    return one.digits === 1 ? sayPower(one.power) : `${one.digits} × ${sayPower(one.power)}`
  }
  for (const [each, name] of large) {
    // Its figures stand so many places past that name's own
    if (size >= each) return `${written(digits, power - Math.log10(each))} ${name}`
  }
  return written(digits, power)
}

// A count with its unit, which is said as one only of exactly one
const counted = (said: string, one: string, many: string): string => `${said} ${said === '1' ? one : many}`

const lightYear = 9.4607304725808e15

// From the smallest length with a name in everyday use, each a thousand of the one before
const small = [
  [1, 'm'],
  [1e-3, 'mm'],
  [1e-6, 'µm'],
  [1e-9, 'nm'],
  [1e-12, 'pm'],
  [1e-15, 'fm'],
] as const

// A length, from metres: by its power of ten under a femtometre, in the metre's own steps to a kilometre, in
// kilometres to a tenth of a light-year, and in light-years from there
export function sayLength(metres: number): string {
  const size = Math.abs(metres)
  if (size === 0) return '0 m'
  if (!Number.isFinite(size)) return '∞'
  if (size >= lightYear / 10) return counted(count(size / lightYear, 3), 'light-year', 'light-years')
  if (size >= 1e3) return `${count(size / 1e3, 3)} km`
  for (const [each, unit] of small) if (size >= each) return `${count(size / each, 3)} ${unit}`
  const { digits, power } = rounded(size, 1)
  return `${digits === 1 ? '' : `${digits} × `}${sayPower(power)} m`
}

const minute = 60
const hour = 3600
const day = 86400
// A year of 365.25 days
const year = 31557600

// A span of play, from seconds, to two figures. One too short to see in play is said so: under a thousandth of a
// second
export function saySpan(seconds: number): string {
  const size = Math.abs(seconds)
  if (size < 1e-3) return 'too brief to see'
  if (!Number.isFinite(size)) return '∞'
  if (size < 2 * minute) return counted(count(size, 2), 'second', 'seconds')
  if (size < 2 * hour) return `${count(size / minute, 2)} minutes`
  if (size < 2 * day) return `${count(size / hour, 2)} hours`
  if (size < 2 * year) return `${count(size / day, 2)} days`
  return `${count(size / year, 2)} years`
}

// A count of years, to three figures. One past what a number holds is said by its power of ten, and one with no
// end as such
export function sayYears(years: number): string {
  const size = Math.abs(years)
  if (!Number.isFinite(size)) return '∞'
  return counted(count(size, 3), 'year', 'years')
}
