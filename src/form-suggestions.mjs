export function suggestFields(lines, viewport, scale) {
  const suggestions = [];
  for (const line of lines) {
    const text = line.text.trim();
    const marker = text.match(/^(\[\s*\]|\(\s*\))\s*(.+)$/);
    if (marker) {
      const type = marker[1][0] === '[' ? 'checkbox' : 'radio';
      const x = line.bbox.x0 / scale;
      const y = Math.max(0, line.bbox.y0 / scale - 2);
      const size = Math.min(20, viewport.width - x, viewport.height - y);
      if (size >= 5) suggestions.push({ type, name: marker[2].replace(/\./g, '').trim(),
        display: { x, y, width: size, height: size } });
      continue;
    }
    if (!/:\s*$/.test(text)) continue;
    const name = text.replace(/:\s*$/, '').trim().replace(/\./g, '');
    const type = /assinatura/i.test(name) ? 'signature' : 'text';
    const x = line.bbox.x1 / scale + 4;
    const y = Math.max(0, line.bbox.y0 / scale - 2);
    const width = Math.min(180, viewport.width - x - 2);
    const height = Math.min(24, viewport.height - y);
    if (name && width >= 30 && height >= 5) suggestions.push({ type, name, display: { x, y, width, height } });
  }
  return suggestions;
}
