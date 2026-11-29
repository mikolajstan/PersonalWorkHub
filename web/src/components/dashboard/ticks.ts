/**
 * Round numbers for a chart's value axis, from 0 up to at least `max`, in steps of 1, 2 or 5
 * times a power of ten, about `count` steps in all. For a max of 37: 0, 10, 20, 30, 40.
 * Counts of tasks are whole numbers, so the step is never below 1.
 */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 1);
  const ticks: number[] = [];
  for (let tick = 0; tick < max + step; tick += step) ticks.push(tick);
  return ticks;
}
