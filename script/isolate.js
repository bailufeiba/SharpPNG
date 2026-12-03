const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

async function countColors(buf) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const set = new Set();
  const ch = info.channels;
  for (let i = 0; i < data.length; i += ch) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = ch >= 4 ? data[i + 3] : 255;
    set.add(((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
  }
  return set.size;
}

(async () => {
  const src = 'C:/Users/user/Desktop/tmp/test/Card_1015.png';
  const tests = [
    ['no-options', () => sharp(src).png()],
    ['effort-only', () => sharp(src).png({ effort: 9 })],
    ['effort1', () => sharp(src).png({ effort: 1 })],
    ['compression9', () => sharp(src).png({ compressionLevel: 9 })],
    ['compression9+adaptive', () => sharp(src).png({ compressionLevel: 9, adaptiveFiltering: true })],
    ['palette-false', () => sharp(src).png({ palette: false })],
    ['palette-true-256', () => sharp(src).png({ palette: true })],
    ['palette-true-effort9', () => sharp(src).png({ palette: true, effort: 9 })],
  ];
  for (const [name, make] of tests) {
    try {
      const buf = await make().toBuffer();
      const colors = await countColors(buf);
      console.log(`${name.padEnd(24)} size=${String(buf.length).padStart(7)} uniqueColors=${colors}`);
    } catch (e) {
      console.log(`${name.padEnd(24)} ERROR ${e.message}`);
    }
  }
})();
