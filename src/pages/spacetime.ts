import { mount } from '../core/page.ts'
import { game } from '../games/spacetime/game.ts'
import { looks } from '../games/spacetime/looks.ts'
import { site } from './site.ts'

// The site's page: Spacetime, in the element the page keeps for it
const root = document.getElementById('root')
if (!root) throw new Error('The page has no element to put the game in')
mount({ root, game, looks, site })
