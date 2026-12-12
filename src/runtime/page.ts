/** The page a window draws, by its Tauri label: the notice, Settings, or Hasu itself (the panel, or a browser tab). */
export type Page = 'notice' | 'settings' | 'panel'

export const pageOf = (label: string | undefined): Page => (label === 'notice' || label === 'settings' ? label : 'panel')
