/**
 * What you type, with plain quotes. macOS turns ' into ’ (and " into “ ”) as you type in the
 * Mac app, and Hasu's rule phrases ("what's next", "stopped: …") are written with plain ones (L36).
 */
export const plain = (text: string): string => text.replace(/[‘’‛]/g, "'").replace(/[“”‟]/g, '"')
