# Spacetime

**TypeScript + React + three.js + React Three Fiber + Vite + WebGPU**

Spacetime is a 3D crowd game in the browser, at its start: a track with the player's squad at its near end and a horde down it, each a crowd of up to thousands of units drawn as one instanced mesh.

## Stack

| | |
| --- | --- |
| [TypeScript](https://www.typescriptlang.org) | Strict types across the whole app |
| [React](https://react.dev) | Components and state for the scene and its panels |
| [three.js](https://threejs.org) | Rendering, with its WebGPU renderer |
| [React Three Fiber](https://r3f.docs.pmnd.rs) | The three.js scene, written as React components |
| [Vite](https://vite.dev) | The dev server and the production build |
| [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) | The GPU API three.js renders with, falling back to WebGL 2 in browsers without it |

Around them are drei's helpers, a leva control panel, zustand for game state, and Oxlint for linting.

## Controls

Drag to turn the view, scroll or pinch to zoom, and right-drag or drag with two fingers to move it. The panel at the top right sets the size of each crowd: **Squad**, the player's, and **Horde**.

## Workflow

- **Reviewed before it's committed.** Every batch of work goes through `/commit`, a [Claude Code skill](.claude/skills/commit/SKILL.md) that serves as the final code review. It's adapted from a shared [baseline](https://github.com/snovakow/Claude-Skills/tree/main/skills/commit), and it runs in a fresh thread, so the review starts without the author's assumptions. It reads every changed line for bugs, React Three Fiber and three.js pitfalls, type and lint escapes, new dependencies, leftovers and anything that shouldn't be public. Then it runs the checks, splits the work into focused commits with descriptive messages, and keeps this README accurate.
- **Versioned checkpoints.** Versions start at 0.0.0 and count up by what each release holds: the middle number for a feature, the last for anything less, and the first for a milestone. Each reviewed batch ends with a version commit, which marks where the next review starts and adds the release's notes to the changelog.
- **Current dependencies.** Packages and tools track their latest releases, and each review reports anything that has fallen behind.
- **Branches and deploys.** Work lands on `development` and reaches `main` by merge once it has settled. The live site is a static build of `main`.

## Running it locally

You need Node.js 22.12 or later, and a browser with WebGPU or WebGL 2. Then run `npm install`, followed by `npm run dev`, and open the address it prints.

The scene draws with WebGPU where the browser has it, and with WebGL 2 elsewhere. Adding `?webgl` to the address draws with WebGL 2 anyway, to compare the two. The browser's console says which of the two is drawing.

`npm run lint` and `npm run typecheck` check the code, and `npm test` runs its tests on Node's own test runner. `npm run build` makes a static site in `dist/`. It uses relative paths, so it works from any folder you copy it to, and `npm run preview` serves it locally.
