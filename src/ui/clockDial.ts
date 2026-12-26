// Project a 24-hour ring, viewed from above. Perspective widens the
// intervals at the front without changing the outer ellipse.
const cx = 132, cy = 56, rx = 114, ry = 39;
const depth = 0.16;
const aspect = Math.sqrt(1 - depth * depth);
const turn = 2 * Math.PI;
const minutesPerRad = 1440 / turn;

export function ringScale(hour: number) {
  const strokes = ['', '', ''];
  const labels = [];
  for (let i = 0; i < 144; i++) {
    const angle = (i - hour * 6) * turn / 144;
    const cos = Math.cos(angle);
    const scale = 1 / (1 - depth * cos);
    const u = Math.sin(angle) * aspect * scale;
    const v = (cos - depth) * scale;
    const x = cx + rx * u, y = cy + ry * v;
    const level = i % 6 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
    const length = [5.2, 8.2, 12][level]! * scale;
    const dx = u * length, dy = v * length;
    // Combine the 144 marks into three paths. The rear uses the same
    // geometry as the front, with a softer focus and reduced contrast.
    strokes[level] += 'M' + x.toFixed(2) + ' ' + y.toFixed(2)
      + 'l' + (-dx).toFixed(2) + ' ' + (-dy).toFixed(2);
    if (level === 2 && v > 0.14) {
      labels.push({
        text: String(i / 6).padStart(2, '0'),
        x: x + 10 * u, y: y + 13 * v + 3,
        size: 8 + 2.5 * v, alpha: Math.min(1, (v - 0.14) * 3),
      });
    }
  }
  return { strokes, labels };
}

// Invert the projection so a tick stays under the pointer on either
// half of the dial. Extend horizontal swipes past the ends of the rim.
export function ringDragMinutes(x: number, y: number, nextX: number, nextY: number) {
  const u = (x - cx) / rx, v = (y - cy) / ry;
  const u2 = (nextX - cx) / rx, v2 = (nextY - cy) / ry;
  const swipe = (u2 - u) * (1 - depth) / aspect * (v < -depth ? -1 : 1);
  const radius = Math.hypot(u, v);
  const weight = Math.max(0, Math.min(1, (radius - 0.45) * 3, (1.5 - radius) * 2.5));
  const angle = Math.atan2(u2 * aspect, v2 + depth) - Math.atan2(u * aspect, v + depth);
  const arc = Math.atan2(Math.sin(angle), Math.cos(angle));
  return (swipe + (arc - swipe) * weight) * minutesPerRad;
}
