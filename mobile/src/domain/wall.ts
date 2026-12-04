import { MEDALS } from './milestones';

/**
 * The Proof Wall, bottom to top, as day numbers of the current run.
 * Every row is WALL_U units wide and centred: regular bricks are 1 unit, milestone bricks 2, and stone
 * corner pieces fill each end equally. Each milestone (30, 60, 90, 180, 270) is the middle of a 15-day
 * row so the milestones stack in a centre column; row lengths alternate so the joints stagger.
 * Day 365 is the capstone across the whole top row.
 */
export const WALL_U = 17;
export const WALL_PLAN: (number | 'M')[] = [11, 11, 'M', 15, 'M', 15, 'M', 15, 14, 15, 16, 15, 'M', 15, 14, 15, 16, 15, 'M', 15, 14, 15, 14, 15, 14];

let cache: number[][] | null = null;

export function wallRows(): number[][] {
  if (cache) return cache;
  const rows: number[][] = [];
  let d = 1;
  for (const x of WALL_PLAN) {
    const n = x === 'M' ? 15 : x;
    rows.push(Array.from({ length: n }, (_, i) => d + i));
    d += n;
  }
  rows.push([365]);
  cache = rows;
  return rows;
}

const isMilestoneBrick = (k: number) => k !== 365 && MEDALS.some((M) => M.m === k);

/** Units a row's bricks take up (milestone bricks are 2 wide). */
export const rowUnits = (row: number[]) => row.length + (row.some(isMilestoneBrick) ? 1 : 0);

/** Width of the stone piece at each end of a row, in units. */
export const stoneUnits = (row: number[]) => (row.length === 1 ? 0 : (WALL_U - rowUnits(row)) / 2);

export const isBig = isMilestoneBrick;
