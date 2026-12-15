# Spacetime

**TypeScript + React + three.js + React Three Fiber + Vite + WebGPU**

Spacetime is a 3D crowd runner in the browser, at its start, under one law: a level starts with one unit and ends with many. Two of its levels can be played, one after the other on its journey through Space. The mass that finishes the first is fused into one unit, the view pulls back from it through every power of ten between the two levels' sizes, and the second starts from that unit.

Splinter, the first, is a capillary on the way to a wound, where the crowd is white cells that do nothing at range: they eat the bacteria that antibodies have marked, growing by each, and lose one for one to every other. The bacteria stand in colonies that double where they stand, some marked from the start and some only as the crowd draws near, while a pulse in the flow carries the crowd faster and gates add to it and double it. Past a clot, which the crowd pays its way through, the bacteria held behind it come loose and swim at the crowd.

Greenwood, the second, is a valley road whose gates add to the crowd, take from it, multiply it and divide it. The crowd fires by itself at what stands against it: squads that hold their ground or advance, blockers that seal gates until they are broken, and a horde of thousands that chases it back from the head of the valley. At the valley's head a captain throws strikes onto the road, each marked by a ring before it lands, and a tree held by a rope falls across the road once the crowd's fire breaks the rope.

Each crowd is drawn as instances, the part of it far off in less detail, so that it can run to thousands of units.

The page opens on its title, with the game's two ideas, each a map of its levels. Evolution is a timeline of dates from 13.8 billion years ago, through today, to the death of the Sun, the last star and the last black hole. Scale is two ladders tied by the speed of light, one of sizes for the journey through Space and one of clocks for the journey through Time. Every level stands at a size, a date and a clock, shown on its card and at the top left in play, where the date moves on by the clock. A journey's levels open in order, each once the level before it among those that can be played is finished.

## Stack

| | |
| --- | --- |
| [TypeScript](https://www.typescriptlang.org) | Strict types across the whole app |
| [React](https://react.dev) | Components and state for the screens laid over the 3D view |
| [three.js](https://threejs.org) | Rendering, with its WebGPU renderer |
| [React Three Fiber](https://r3f.docs.pmnd.rs) | The canvas the 3D view draws in, and its frame loop |
| [Vite](https://vite.dev) | The dev server and the production build |
| [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) | The GPU API three.js renders with, falling back to WebGL 2 in browsers without it |

Around them are zustand for game state, drei's helpers and a leva control panel for the debug view, and Oxlint for linting.

## Controls

Drag across the screen to steer, from wherever the drag begins: one screen width takes the crowd from one wall to the other. The left and right arrow keys, or A and D, steer too. Esc or P pauses a run and resumes it; the pause button and leaving the tab pause it too, and the pause screen holds the settings. The count at the top of the screen is the size of the crowd, and the bar under it shows how far along the level it has come. On a map, a drag, the wheel, the arrow keys and Page Up and Page Down move along it, and Home returns to where it opened.

## Workflow

- **Reviewed before it's committed.** Every batch of work goes through `/commit`, a [Claude Code skill](.claude/skills/commit/SKILL.md) that serves as the final code review. It's adapted from a shared [baseline](https://github.com/snovakow/Claude-Skills/tree/main/skills/commit), and it runs in a fresh thread, so the review starts without the author's assumptions. It reads every changed line for bugs, React Three Fiber and three.js pitfalls, type and lint escapes, new dependencies, leftovers and anything that shouldn't be public. Then it runs the checks, splits the work into focused commits with descriptive messages, and keeps this README accurate.
- **Versioned checkpoints.** Versions start at 0.0.0 and count up by what each release holds: the middle number for a feature, the last for anything less, and the first for a milestone. Each reviewed batch ends with a version commit, which marks where the next review starts and adds the release's notes to the changelog.
- **Current dependencies.** Packages and tools track their latest releases, and each review reports anything that has fallen behind.
- **Branches and deploys.** Work lands on `development` and reaches `main` by merge once it has settled. The live site is a static build of `main`.

## Running it locally

You need Node.js 22.12 or later, and a browser with WebGPU or WebGL 2. Then run `npm install`, followed by `npm run dev`, and open the address it prints.

To play it on an iPhone, run `node checks/secure.mjs` on a Mac instead. It starts the dev server and serves it over HTTPS on the local network, under a certificate it makes itself, since Safari on an iPhone runs the page far too slowly from a plain-HTTP address and offers WebGPU only over HTTPS. It prints the address to open on the phone, and how to accept the certificate there.

The scene draws with WebGPU where the browser has it, and with WebGL 2 elsewhere. Adding `?webgl` to the address draws with WebGL 2 anyway, to compare the two. The browser's console says which of the two is drawing. Where WebGPU fails in play, the page switches to WebGL 2 and the run goes on from where it stood.

The page draws at one of three quality tiers, Phone, Mid and Full, each with more detail than the one before. It guesses a tier from the device and corrects it by how fast frames come, stepping down a tier in play rather than slowing; the console says each step. The Quality setting holds a tier, and so does `?tier=phone`, `?tier=mid` or `?tier=full` in the address.

Adding `?debug` opens the debug view: a frame meter, and a leva panel whose switch adds an orbit camera to look at the game from anywhere. The address takes other flags too, which let the checks play the page with no one at the controls; `src/core/shell/flags.ts` lists them.

`npm run lint` and `npm run typecheck` check the code, and `npm test` runs its tests on Node's own test runner. The live checks in `checks/` go further: they play the page in headless Chrome on both backends, and hold what it shows to the same rules run in Node. They need Chrome installed on macOS and a server of the page, and each file's opening comment says how to run it. `npm run build` makes a static site in `dist/`. It uses relative paths, so it works from any folder you copy it to, and `npm run preview` serves it locally.
