/** The page for a hash (S10): `#lab` the sound lab, `#cards` the card gallery (dev only), else Hasu. */
export const routeOf = (hash: string, dev: boolean): 'lab' | 'cards' | 'app' =>
  hash === '#lab' ? 'lab' : hash === '#cards' && dev ? 'cards' : 'app'
