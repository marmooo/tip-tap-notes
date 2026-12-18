// NPS density fix test for Tip Tap Notes (Deno).
// Place at the repository root and run: deno test nps-fix_test.js
import { DIFFICULTIES, thinNotes } from "../src/rhythm-game.js";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Representative NPS: same definition as patched measureNps
// (4s sliding windows from the first note, 70th percentile).
function measureNps(times) {
  if (times.length === 0) return 0;
  const duration = times[times.length - 1] - times[0];
  if (duration <= 4) return times.length / duration;
  const counts = [];
  let left = 0, right = 0;
  const t0 = times[0];
  for (let t = t0; t + 4 <= t0 + duration; t += 1) {
    while (left < times.length && times[left] < t) left++;
    if (right < left) right = left;
    while (right < times.length && times[right] < t + 4) right++;
    counts.push(right - left);
  }
  counts.sort((a, b) => a - b);
  return counts[Math.min(counts.length - 1, Math.floor(counts.length * 0.7))] /
    4;
}

function maxInWindow(times, win) {
  let best = 0, left = 0;
  for (let right = 0; right < times.length; right++) {
    while (times[right] - times[left] >= win) left++;
    best = Math.max(best, right - left + 1);
  }
  return best;
}

function gridNotes(
  { bpm, div, dur, seconds, offset = 0, pitches = [60, 64], gap = null },
) {
  const notes = [];
  const step = 60 / bpm / div;
  for (let t = offset; t < offset + seconds; t += step) {
    if (gap && t >= gap[0] && t < gap[1]) continue;
    pitches.forEach((p, k) => {
      notes.push({
        noteNumber: p,
        startTime: t,
        endTime: t + dur,
        channel: k,
        programNumber: 0,
      });
    });
  }
  notes.sort((a, b) => a.startTime - b.startTime);
  return notes;
}

function chart(notes, diffName) {
  const result = thinNotes(notes, 4, DIFFICULTIES[diffName]);
  const times = result.map((r) => r.startTime);
  return { result, times, rep: measureNps(times) };
}

function assertInBand(name, notes, diffName) {
  const [lo, hi] = DIFFICULTIES[diffName].targetNps;
  const { result, rep } = chart(notes, diffName);
  assert(
    rep >= lo && rep <= hi,
    `${name} ${diffName}: rep=${
      rep.toFixed(2)
    } not in [${lo}, ${hi}] (chart=${result.length})`,
  );
  return { result, rep };
}

// Positive control: BPM160 eighth-note grid.
// Old code: NORMAL rep=5.50 (band 3-4 skipped, dense side returned).
// Fixed code: rep=3.50.
Deno.test("grid160-8th: BASIC/NORMAL/HARD stay in band", () => {
  const grid160 = gridNotes({
    bpm: 160,
    div: 2,
    dur: 0.17,
    seconds: 100,
    offset: 1.5,
  });
  assertInBand("grid160-8th", grid160, "BASIC");
  const normal160 = assertInBand("grid160-8th", grid160, "NORMAL");
  assert(
    normal160.result.length >= 320 && normal160.result.length <= 370,
    `grid160-8th NORMAL chart=${normal160.result.length} not in [320, 370]`,
  );
  assertInBand("grid160-8th", grid160, "HARD");
});

// BLADES tempo (170 BPM eighth grid): NORMAL must stay in band.
Deno.test("grid170-8th: NORMAL stays in band", () => {
  const grid170 = gridNotes({
    bpm: 170,
    div: 2,
    dur: 0.17,
    seconds: 100,
    offset: 1.411764,
  });
  assertInBand("grid170-8th", grid170, "NORMAL");
});

// EXPERT on a 16th-note grid. Old code: rep=10.75 (above 6-9).
Deno.test("grid160-16th: EXPERT stays in band", () => {
  const grid16 = gridNotes({
    bpm: 160,
    div: 4,
    dur: 0.09,
    seconds: 100,
    offset: 1.5,
  });
  assertInBand("grid160-16th", grid16, "EXPERT");
});

// EASY needs longer notes to pass its 0.25s minimum-duration filter.
Deno.test("grid160-8th-long: EASY stays in band", () => {
  const gridEasy = gridNotes({
    bpm: 160,
    div: 2,
    dur: 0.30,
    seconds: 100,
    offset: 1.5,
  });
  assertInBand("grid160-8th-long", gridEasy, "EASY");
});

// Sparse control: 1 note/sec. Below band by design (no filling),
// but thinning must not drop the chart away.
Deno.test("sparse: NORMAL keeps notes", () => {
  const sparse = gridNotes({
    bpm: 60,
    div: 1,
    dur: 0.4,
    seconds: 60,
    pitches: [60],
  });
  const sparseChart = chart(sparse, "NORMAL");
  assert(
    sparseChart.result.length >= 58 && sparseChart.rep <= 1.25,
    `sparse NORMAL chart=${sparseChart.result.length} rep=${
      sparseChart.rep.toFixed(2)
    }`,
  );
});

// Gap control: 10s of silence must not produce a catch-up burst.
Deno.test("gap: NORMAL in band, no burst after silence", () => {
  const gapNotes = gridNotes({
    bpm: 160,
    div: 2,
    dur: 0.17,
    seconds: 100,
    offset: 1.5,
    gap: [41.5, 51.5],
  });
  const gapChart = chart(gapNotes, "NORMAL");
  const afterGap = gapChart.times.filter((t) => t >= 51.5 && t < 52.5).length;
  assert(
    gapChart.rep >= 3 && gapChart.rep <= 4,
    `gap NORMAL rep=${
      gapChart.rep.toFixed(2)
    } not in [3, 4] (chart=${gapChart.result.length})`,
  );
  assert(
    afterGap <= 4 && maxInWindow(gapChart.times, 1) <= 5,
    `gap NORMAL burst: afterGap1s=${afterGap} max1s=${
      maxInWindow(gapChart.times, 1)
    }`,
  );
});
