import test from 'node:test';
import assert from 'node:assert/strict';
import { crispStyle, stretchesLayers } from './useCrispWorld.js';

test('only the Linux system web view needs the redraw', () => {
  assert.equal(stretchesLayers('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'), true);
  assert.equal(stretchesLayers('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'), false);
  assert.equal(stretchesLayers('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'), false);
  assert.equal(stretchesLayers('Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0'), false);
});

test('cards are laid out at the shown size and scaled back, never below normal size', () => {
  assert.deepEqual(crispStyle(0.4), { zoom: '', transform: '' });
  assert.deepEqual(crispStyle(1), { zoom: '', transform: '' });
  assert.deepEqual(crispStyle(2), { zoom: '2', transform: 'scale(0.5)' });
  assert.equal(crispStyle(9).zoom, '4');
});
