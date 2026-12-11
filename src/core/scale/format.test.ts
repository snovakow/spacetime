import assert from 'node:assert/strict'
import test from 'node:test'
import { sayLength, sayPower, saySpan, sayYears } from './format.ts'
import { crossing, spanAtClock } from './scale.ts'

const year = 31557600
const week = 604800

await test('a power of ten is said with its power raised', () => {
  assert.equal(sayPower(0), '10⁰')
  assert.equal(sayPower(9), '10⁹')
  assert.equal(sayPower(14), '10¹⁴')
  assert.equal(sayPower(100), '10¹⁰⁰')
  assert.equal(sayPower(-27), '10⁻²⁷')
  assert.equal(sayPower(7.6), '10⁸')
})

await test('a span of play is said to two figures, in the unit that fits it', () => {
  assert.equal(saySpan(1), '1 second')
  assert.equal(saySpan(2.25), '2.3 seconds')
  assert.equal(saySpan(0.44), '0.44 seconds')
  assert.equal(saySpan(90), '90 seconds')
  assert.equal(saySpan(1000), '17 minutes')
  assert.equal(saySpan(3 * 3600), '3 hours')
  assert.equal(saySpan(40 * 86400), '40 days')
  assert.equal(saySpan(79.2 * year), '79 years')
  // What a second, 2.5 billion seconds and 225 million years come to at a clock
  assert.equal(saySpan(spanAtClock(1, 1e-12)), '32,000 years')
  assert.equal(saySpan(spanAtClock(2.5e9, 1e-12)), '79 trillion years')
  assert.equal(saySpan(spanAtClock(225e6 * year, 1e-12)), '2 × 10²⁰ years')
  assert.equal(saySpan(spanAtClock(2.5e9, 1e-3)), '79,000 years')
  assert.equal(saySpan(spanAtClock(2.5e9, week)), '69 minutes')
  assert.equal(saySpan(spanAtClock(225e6 * year, week)), '370 years')
  assert.equal(saySpan(spanAtClock(225e6 * year, 1e8 * year)), '2.3 seconds')
})

await test('a span under a thousandth of a second of play is too brief to see', () => {
  assert.equal(saySpan(0.001), '0.001 seconds')
  assert.equal(saySpan(0.00099), 'too brief to see')
  assert.equal(saySpan(spanAtClock(1, week)), 'too brief to see')
  assert.equal(saySpan(spanAtClock(2.5e9, 1e8 * year)), 'too brief to see')
  assert.equal(saySpan(0), 'too brief to see')
})

await test('a count of years is said to three figures, and past what a number holds by its power of ten', () => {
  assert.equal(sayYears(1), '1 year')
  assert.equal(sayYears(79), '79 years')
  assert.equal(sayYears(400000), '400,000 years')
  assert.equal(sayYears(31689), '31,700 years')
  assert.equal(sayYears(225e6), '225 million years')
  assert.equal(sayYears(13.8e9), '13.8 billion years')
  assert.equal(sayYears(999e12), '999 trillion years')
  assert.equal(sayYears(999.6e12), '10¹⁵ years')
  assert.equal(sayYears(1e15), '10¹⁵ years')
  assert.equal(sayYears(2.25e20), '2 × 10²⁰ years')
  assert.equal(sayYears(1e100), '10¹⁰⁰ years')
  assert.equal(sayYears(Infinity), '∞')
  // It says a size: which way a date lies is for the game to say
  assert.equal(sayYears(-4e9), '4 billion years')
})

await test('a length is said in the unit that fits it, from the smallest sizes to the largest', () => {
  assert.equal(sayLength(1), '1 m')
  assert.equal(sayLength(30), '30 m')
  assert.equal(sayLength(0.0015), '1.5 mm')
  assert.equal(sayLength(5e-7), '500 nm')
  assert.equal(sayLength(8.4e-16), '8 × 10⁻¹⁶ m')
  assert.equal(sayLength(1.7e-15), '1.7 fm')
  assert.equal(sayLength(1e-18), '10⁻¹⁸ m')
  assert.equal(sayLength(3e-17), '3 × 10⁻¹⁷ m')
  assert.equal(sayLength(384400e3), '384,000 km')
  assert.equal(sayLength(1.496e11), '150 million km')
  assert.equal(sayLength(4.0e16), '4.23 light-years')
  assert.equal(sayLength(9.4607304725808e15), '1 light-year')
  assert.equal(sayLength(1.3e26), '13.7 billion light-years')
  // What light crosses in a second
  assert.equal(sayLength(1 / crossing(1, 299792458)), '300,000 km')
})
