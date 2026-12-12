/**
 * Enter sends; Shift+Enter is a new line (S11). Never while an input method is still composing a
 * character: `isComposing`, or keyCode 229, which Safari reports for that Enter.
 */
export const sendKey = (e: { key: string; shiftKey: boolean; isComposing?: boolean; keyCode?: number }): boolean =>
  e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229
