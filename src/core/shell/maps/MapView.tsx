import { useEffect, useMemo, useRef } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { useStore } from 'zustand'
import type { Canvas2D } from '../../canvas/tile.ts'
import type { Idea } from '../../game/manifest.ts'
import type { Host } from '../host.ts'
import { mapViews } from '../registry.tsx'
import { createWords } from '../words.ts'
import './maps.css'

// The map screen: the map of the idea in hand. This file holds what every kind of map shares: the canvas, where
// the view stands along the map, and the finger, the wheel and the keys that move it. A kind's view says the
// rest in two parts: its words, which it draws on the page as any part of the shell does, and its chart, which
// lays the view out, places those words and draws the canvas. The chart is a member of the view itself, so that
// a view imports nothing of this file but its types: this file reaches every view through their registry, and
// a view that reached back would close a ring.
//
// It writes data-map-at as the view moves: where the view stands and how long it is, the place of each level and
// each mark in view, in pixels along the view from its trailing edge, and how far the horizon stands from the
// leading edge, with whatever else the kind's chart says of it

// What a chart says of the view as it stands, for the read-out
export interface Sighted {
  readonly levels: readonly (readonly [string, number])[]
  readonly marks: readonly (readonly [string, number])[]
  readonly horizon: number | null
  readonly also?: Readonly<Record<string, number>>
}

// Places one of a view's words, by the name the view gave it in data-word: its middle at a height, and its left
// edge, its middle or its right edge at a place across, in pixels from the map's top left corner; or takes it off
// the map. A word that is handed its text is written only when the text changes
export type Place = (word: string, x: number, y: number, edge: 'left' | 'middle' | 'right', shown?: boolean, text?: string) => void

// How a kind of map is drawn. The view runs up the screen: its trailing edge is the bottom
export interface Chart {
  // Where the view first stands along the map, in the map's own measure, with the least and the most it may:
  // a map with no end has no most
  readonly start: number
  readonly least: number
  readonly most: number | null
  // How much of the map one pixel of a view so long holds
  perPixel(span: number): number
  // Lays out the view where it now stands: called when it has moved or changed its size, and never for a frame
  // in which it has not. It places its words with the function it is handed, and gives what the read-out says
  lay(at: number, width: number, span: number, place: Place): Sighted
  // Draws a frame, in pixels from the canvas's top left corner, at the clock in play
  draw(context: Canvas2D, width: number, span: number, tick: number): void
}

// A kind's chart for an idea of the game on the page, or none where the idea's map is not of that kind
export type ChartOf = (host: Host, idea: Idea) => Chart | null

// How fast the view closes on where it was sent, as a share of what is left each second, and how near it comes,
// in pixels, before it is there
const closing = 12
const there = 0.05
// How far a key moves the view, as a share of its length: an arrow, and a page
const arrow = 0.12
const page = 0.9
// The pixels a line of a wheel that counts lines stands for, and the most pixels a point of the canvas is drawn
// with
const wheelLine = 16
const sharpest = 2

const round = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places

const edges = { left: '0', middle: '-50%', right: '-100%' } as const

// The canvas of a map with its view's words over it: it takes the finger and the wheel, and draws the chart every
// frame
function Charted({ host, chart, children }: { host: Host; chart: Chart; children: ReactNode }): ReactElement {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const element = root.current
    const surface = canvas.current
    const context: Canvas2D | null = surface ? surface.getContext('2d') : null
    if (!element || !surface || !context) return () => {}

    // Where the view stands, and where it was sent: a drag moves both, and a wheel or a key sends it
    let at = chart.start
    let sent = at
    let width = 0
    let span = 0
    let ratio = 1
    // Whether the view has moved or changed size since it was last laid out
    let moved = true
    const within = (value: number): number => Math.max(chart.least, chart.most === null ? value : Math.min(chart.most, value))

    // The view's words by name, each found on the page the first time it is placed, with where it was last
    // placed and what it last said, so that a word that has not changed is not written again
    const words = new Map<string, { word: HTMLElement | null; to: string; text: string }>()
    const place: Place = (name, x, y, edge, shown = true, text) => {
      let kept = words.get(name)
      if (!kept?.word?.isConnected) {
        kept = { word: element.querySelector<HTMLElement>(`[data-word="${name}"]`), to: '', text: '' }
        words.set(name, kept)
      }
      const word = kept.word
      if (!word) return
      if (word.hidden === shown) word.hidden = !shown
      if (!shown) return
      if (text !== undefined && kept.text !== text) {
        kept.text = text
        word.textContent = text
      }
      const to = `translate(${round(x, 1)}px, ${round(y, 1)}px) translate(${edges[edge]}, -50%)`
      if (kept.to === to) return
      kept.to = to
      word.style.transform = to
    }

    const measure = (): void => {
      width = element.clientWidth
      span = element.clientHeight
      ratio = Math.min(window.devicePixelRatio || 1, sharpest)
      surface.width = Math.round(width * ratio)
      surface.height = Math.round(span * ratio)
      moved = true
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()

    // A finger or the mouse drags the map with it: down the screen shows what stands further up the map. A press
    // on one of the map's own buttons is the button's
    let dragging = -1
    let last = 0
    const down = (event: PointerEvent): void => {
      if (event.target instanceof Element && event.target.closest('button')) return
      dragging = event.pointerId
      last = event.clientY
      element.setPointerCapture(event.pointerId)
    }
    const drag = (event: PointerEvent): void => {
      if (event.pointerId !== dragging || span === 0) return
      at = within(at + (event.clientY - last) * chart.perPixel(span))
      sent = at
      last = event.clientY
      moved = true
    }
    const up = (event: PointerEvent): void => {
      if (event.pointerId === dragging) dragging = -1
    }
    // The wheel scrolls it as a page: down the wheel is down the map
    const wheel = (event: WheelEvent): void => {
      if (span === 0) return
      event.preventDefault()
      const pixels = event.deltaMode === 1 ? event.deltaY * wheelLine : event.deltaMode === 2 ? event.deltaY * span : event.deltaY
      sent = within(sent - pixels * chart.perPixel(span))
    }
    const key = (event: KeyboardEvent): void => {
      if (span === 0 || event.altKey || event.ctrlKey || event.metaKey) return
      const by = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? arrow : event.key === 'ArrowDown' || event.key === 'ArrowLeft' ? -arrow : event.key === 'PageUp' ? page : event.key === 'PageDown' ? -page : 0
      if (by !== 0) sent = within(sent + by * span * chart.perPixel(span))
      else if (event.key === 'Home') sent = within(chart.start)
      else return
      event.preventDefault()
    }
    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', drag)
    element.addEventListener('pointerup', up)
    element.addEventListener('pointercancel', up)
    element.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)

    const unframed = host.onFrame((view) => {
      if (span === 0) return
      if (at !== sent) {
        // The view closes on where it was sent by the frame's own seconds, so it moves the same at any frame rate
        at += (sent - at) * (1 - Math.exp(-closing * view.seconds))
        if (Math.abs(sent - at) < there * chart.perPixel(span)) at = sent
        moved = true
      }
      if (moved) {
        moved = false
        const sighted = chart.lay(at, width, span, place)
        host.readout.set('map-at', JSON.stringify({ at: round(at, 4), span, levels: sighted.levels, marks: sighted.marks, horizon: sighted.horizon, ...sighted.also }))
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, span)
      chart.draw(context, width, span, view.tick + view.alpha)
    })

    return () => {
      unframed()
      observer.disconnect()
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointermove', drag)
      element.removeEventListener('pointerup', up)
      element.removeEventListener('pointercancel', up)
      element.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
    }
  }, [host, chart])

  return (
    <div className="map-view" ref={root}>
      <canvas className="map-canvas" ref={canvas} />
      {children}
    </div>
  )
}

// The map of the idea in hand, under its name, with the way back to the title
export function MapView({ host }: { host: Host }): ReactElement | null {
  const id = useStore(host.store, (state) => state.idea)
  const idea = host.game.ideas?.find((one) => one.id === id)
  const View = idea?.map ? mapViews[idea.map.kind] : null
  const chart = useMemo(() => (idea && View ? View.chart(host, idea) : null), [host, idea, View])
  if (!idea || !View || !chart) return null
  const words = createWords(host.game.words)
  return (
    <div className="map">
      <Charted host={host} chart={chart}>
        <View host={host} idea={idea} />
      </Charted>
      <header className="map-head">
        <button type="button" className="map-back" aria-label={words('back', 'Back')} onClick={() => host.actions.toTitle()}>
          ‹
        </button>
        <h1 className="map-name">{idea.name}</h1>
        {idea.line !== undefined && <p className="map-line">{idea.line}</p>}
      </header>
    </div>
  )
}
