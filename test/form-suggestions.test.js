const { test } = require('node:test');
const assert = require('node:assert/strict');

test('sugere tipos de campo a partir de rótulos e marcas reconhecidas', async () => {
  const { suggestFields } = await import('../src/form-suggestions.mjs');
  const line = (text, y) => ({ text, bbox: { x0: 20, y0: y, x1: 140, y1: y + 20 } });
  const result = suggestFields([
    line('Nome:', 20), line('Assinatura:', 80), line('[ ] Aceito', 140), line('( ) Sim', 200), line('Título', 260)
  ], { width: 300, height: 400 }, 2);
  assert.deepEqual(result.map((item) => item.type), ['text', 'signature', 'checkbox', 'radio']);
  assert.deepEqual(result.map((item) => item.name), ['Nome', 'Assinatura', 'Aceito', 'Sim']);
  assert.ok(result.every((item) => item.display.x + item.display.width <= 300));
});
