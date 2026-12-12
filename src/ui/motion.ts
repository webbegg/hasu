/**
 * The delay of item `i` in a list that comes in one after another. Only the first 3 items
 * stagger; the rest come with the third, so a long list never trickles in, and nothing
 * waits more than 120 ms (DESIGN, Motion; T37).
 */
export const stagger = (i: number, step = 0.04) => Math.min(Math.min(i, 2) * step, 0.12)
