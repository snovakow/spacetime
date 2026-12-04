// The tableau is the small picture a beat asks the stage for while a passage or an ending plays and no level is
// drawn. It is five values and no more: every beat of the step in play writes its own of them, and the stage
// draws what they say with the skins of the look it holds
export interface Tableau {
  // What stands in the picture: nothing, one unit, or a mass of them
  show: 'none' | 'one' | 'mass'
  // How many the mass holds, drawn by rank as a level's count is
  count: number
  // How far the picture is pulled back, in powers of ten: 0 as a level is played, and at 1 the mass is drawn a
  // tenth as large
  zoom: number
  // A factor on the mass's spacing, 1 when neutral, as the world's spread is
  spread: number
  // How dim the whole picture is: 0 as lit, 1 dark
  dim: number
}
