// Lay out opposite seats as a pair reflected through the centre of the felt.
// A slot holds a whole row of six, including room for a sideways riichi.
const ROWS = 5;
const GAP = 0.65;
const BANK_GAP = 3 * GAP;
const EPS = 0.0001;

function roomForBanks(halfLength, bank, pitch, hubHalf) {
  // Include positions flush with either board edge or with the score panel.
  // All candidate origins keep the first bank beside the panel.
  const origins = [-hubHalf, -bank / 2, hubHalf - bank];
  for (let i = -4; i <= 4; i++) {
    origins.push(-halfLength + i * pitch, halfLength - bank + i * pitch);
  }
  return [...new Set(origins.filter(x => x < 0 && x + bank > 0 && x >= -halfLength - EPS && x + bank <= halfLength + EPS))];
}

function order(a, b) {
  // Keep ordinary rows together. A continuation bank fills outwards too.
  return Math.abs(a.col) - Math.abs(b.col) || a.row - b.row || b.col - a.col;
}

function configurations(along, depth, hubAlong, hubDepth, bank, tileHeight, edgeGap, corners) {
  const pitch = bank + BANK_GAP;
  const stride = tileHeight + GAP;
  const start = hubDepth + edgeGap;
  const origins = roomForBanks(along, bank, pitch, hubAlong);
  const result = [];
  for (const x of origins) {
    const left = Math.ceil((-along - x - EPS) / pitch);
    const right = Math.floor((along - bank - x + EPS) / pitch);
    // Slack along the long axis can also make room for a neighbouring bank.
    for (let rowCount = ROWS; rowCount >= 1; rowCount--) {
      const lastY = depth - rowCount * stride + GAP;
      if (lastY < 0 || (right - left + 1) * rowCount < ROWS) continue;
      for (const y of new Set([start, lastY, Math.max(0, start - stride), Math.max(0, start - 2 * stride)])) {
        if (y > lastY + EPS) continue;
        const slots = [];
        for (let col = left; col <= right; col++) {
          for (let row = 0; row < rowCount; row++) {
            const x1 = x + pitch * col, y1 = y + stride * row;
            if (y1 < start - EPS && x1 + bank > -hubAlong - edgeGap && x1 < hubAlong + edgeGap) continue;
            const slot = { col, row, x1, y1, x2: x1 + bank, y2: y1 + tileHeight };
            if (!corners.some(rect => overlap(slot, rect))) slots.push(slot);
          }
        }
        slots.sort(order);
        if (slots.length < ROWS) continue;
        const first = slots[0];
        result.push({ slots, penalty: Math.abs(first.x1 + hubAlong) * .2 + Math.abs(first.y1 - hubDepth) });
      }
      // With the same starting edge a configuration with more rows subsumes
      // all shallower ones, but a flush outer edge can differ for each count.
    }
  }
  return result.sort((a, b) => a.penalty - b.penalty);
}

function overlap(a, b) {
  return a.x1 < b.x2 + GAP && a.x2 + GAP > b.x1 && a.y1 < b.y2 + GAP && a.y2 + GAP > b.y1;
}

function opposite(r) {
  return { x1: -r.x2, x2: -r.x1, y1: -r.y2, y2: -r.y1 };
}

function rotate(r) {
  return { x1: r.y1, x2: r.y2, y1: -r.x2, y2: -r.x1 };
}

function intersectsVertical(h, v) {
  // The right river rotates -90 degrees, and the left river mirrors it.
  return (h.x1 < v.y2 + GAP && h.x2 + GAP > v.y1 &&
    h.y1 < -v.x1 + GAP && h.y2 + GAP > -v.x2) ||
    (h.x1 < -v.y1 + GAP && h.x2 + GAP > -v.y2 &&
    h.y1 < v.x2 + GAP && h.y2 + GAP > v.x1);
}

function firstFive(slots, allowed) {
  // Only take neighbouring banks so the reading order stays recognizable.
  const remaining = slots.filter(allowed);
  if (remaining.length < ROWS) return;
  const chosen = [remaining.shift()];
  while (chosen.length < ROWS) {
    const next = remaining.findIndex(slot => chosen.some(other =>
      Math.abs(slot.row - other.row) + Math.abs(slot.col - other.col) === 1));
    if (next < 0) return;
    chosen.push(remaining.splice(next, 1)[0]);
  }
  return chosen;
}

// On a near-square felt, shift the outer two horizontal rows towards the
// left. A fifth row fits beside the last one, past the end of the side river.
// The side river uses an inner row and a two-by-two block at the edge.
function steppedBanks({ x, y, hubX, hubY, edge, corners = [] }, width, bank, height) {
  const gap = GAP + .01; // leave room for fractional CSS coordinates
  const pitch = height + gap;
  const inner = x - height - 2 * pitch;
  const middle = inner + pitch;
  const near = y - height - 3 * pitch;
  if (near > hubY + height || inner > hubX + height) return;

  const first = inner - bank - gap;
  const outer = -middle + gap;
  const end = y - bank;
  const start = end - bank - gap;
  const row = (x1, y1) => ({ x1, y1, x2: x1 + bank, y2: y1 + height });
  const horizontal = [row(first, near), row(first, near + pitch), row(outer, near + 2 * pitch),
    row(outer, near + 3 * pitch), row(outer + bank + gap, near + 3 * pitch)];
  const vertical = [row(-bank / 2, inner), row(start, middle), row(start, middle + pitch),
    row(end, middle), row(end, middle + pitch)];

  const occupied = [{ x1: -hubX - edge, x2: hubX + edge, y1: -hubY - edge, y2: hubY + edge }, ...corners];
  for (const tileRow of [...horizontal, ...vertical.map(rotate)]) {
    for (const r of [tileRow, opposite(tileRow)]) {
      if (r.x1 < -x - EPS || r.x2 > x + EPS || r.y1 < -y - EPS || r.y2 > y + EPS ||
          occupied.some(other => overlap(other, r))) return;
      occupied.push(r);
    }
  }
  return { width, horizontal, vertical };
}

function pack(bounds, width) {
  const { x, y, hubX, hubY, edge, corners = [] } = bounds;
  const bank = 6.34 * width + 5 * GAP;
  const height = 1.34 * width;
  const horizontal = configurations(x, y, hubX, hubY, bank, height, edge, corners);
  const vertical = configurations(y, x, hubY, hubX, bank, height, edge, corners.map(rotate));
  if (!horizontal.length || !vertical.length) return steppedBanks(bounds, width, bank, height);
  let best;
  // Try both placements first: the scarce direction gets first use of its
  // available slots, and the perpendicular rivers fill around those slots.
  for (const swap of [false, true]) {
    const first = swap ? vertical : horizontal;
    const second = swap ? horizontal : vertical;
    for (const a of first) {
      if (best && a.penalty + second[0].penalty >= best.penalty) break;
      const aRows = firstFive(a.slots, () => true);
      if (!aRows) continue;
      for (const b of second) {
        const penalty = a.penalty + b.penalty;
        if (best && penalty >= best.penalty) break;
        const bRows = firstFive(b.slots, bSlot =>
          aRows.every(aSlot => !(swap ? intersectsVertical(bSlot, aSlot) : intersectsVertical(aSlot, bSlot))));
        if (bRows) best = { width, horizontal: swap ? bRows : aRows, vertical: swap ? aRows : bRows, penalty };
      }
    }
  }
  return best || steppedBanks(bounds, width, bank, height);
}

// A continuation column can force the grid against the outer edge. Slide
// the main column back towards the scores as a unit, stopping at the first
// reserved obstacle. This still uses all 30 slots, even on the first turn.
function alignInnerBank(rows, perpendicular, corners, start) {
  if (rows[0].col !== 0 || rows[0].y1 <= start) return;
  const bank = rows.filter(row => row.col === 0);
  const cross = perpendicular.map(rotate);
  let shift = bank[0].y1 - start;
  for (const obstacle of [...cross, ...cross.map(opposite), ...corners]) {
    if (obstacle.x1 >= bank[0].x2 + GAP || obstacle.x2 + GAP <= bank[0].x1) continue;
    for (const row of bank) {
      if (obstacle.y2 <= row.y1) shift = Math.min(shift, row.y1 - obstacle.y2 - GAP);
    }
  }
  if (shift <= EPS) return;
  for (const row of bank) {
    row.y1 -= shift;
    row.y2 -= shift;
  }
}

let observed;
let observer;
let badges;
let lastWidth;
let lastHeight;

function updateLayout(felt) {
  const w = felt.clientWidth, h = felt.clientHeight;
  if (!w || !h || (w === lastWidth && h === lastHeight)) return;
  // Read the same responsive clearances as the racks and centre panel once
  // per change of the actual felt dimensions, independent of game state.
  const probe = document.createElement('div');
  probe.className = 'ground river-measure';
  felt.append(probe);
  const [side, far, near, hubW, hubH, edge] = getComputedStyle(probe).gridTemplateColumns.split(' ').map(parseFloat);
  probe.remove();
  const badgeProbe = document.createElement('div');
  badgeProbe.style.display = 'contents';
  badgeProbe.innerHTML = badges();
  felt.append(badgeProbe);
  const box = felt.getBoundingClientRect();
  const cx = box.left + w / 2, cy = box.top + (h + far - near) / 2;
  const corners = [...badgeProbe.querySelectorAll('.nameplate, .riichi-pin')].flatMap(el => {
    const b = el.getBoundingClientRect();
    const rect = { x1: b.left - cx, y1: b.top - cy, x2: b.right - cx, y2: b.bottom - cy };
    return [rect, opposite(rect)];
  });
  badgeProbe.remove();
  const bounds = { x: w / 2 - side, y: (h - far - near) / 2, hubX: hubW / 2, hubY: hubH / 2, edge, corners };
  let low = 0, high = Math.max(w, h) / 6, best;
  while (high - low > .15) {
    const mid = (high + low) / 2;
    const candidate = pack(bounds, mid);
    if (candidate) { low = mid; best = candidate; }
    else high = mid;
  }
  if (!best) return;
  alignInnerBank(best.horizontal, best.vertical, corners, bounds.hubY + edge);
  alignInnerBank(best.vertical, best.horizontal, corners.map(rotate), bounds.hubX + edge);
  felt.style.setProperty('--discard-width', best.width + 'px');
  for (const axis of ['horizontal', 'vertical']) {
    best[axis].forEach((p, i) => {
      felt.style.setProperty(`--${axis}-x${i}`, p.x1 + 'px');
      felt.style.setProperty(`--${axis}-y${i}`, p.y1 + 'px');
    });
  }
  lastWidth = w;
  lastHeight = h;
}

export function prepareRivers(renderBadges) {
  const felt = globalThis.document?.getElementById('felt');
  if (!felt?.isConnected) return;
  if (observed !== felt) {
    observer?.disconnect();
    observed = felt;
    badges = renderBadges;
    lastWidth = lastHeight = undefined;
    observer = new ResizeObserver(() => updateLayout(felt));
    observer.observe(felt);
  }
  updateLayout(felt);
}
