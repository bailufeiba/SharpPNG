const sharp = require('sharp');
const path = require('path');

const jobs = [
  ['C:/Users/user/Desktop/tmp/test/Card_1015.png', 'Card.png'],
  ['C:/Users/user/Desktop/tmp/test/Lobby_atlas9.png', 'Atlas.png'],
];

(async () => {
  for (const [src, name] of jobs) {
    const dst = path.join(__dirname, '_check_current', name);
    await sharp(src)
      .png({ compressionLevel: 9, adaptiveFiltering: true, effort: 9 })
      .toFile(dst);

    const meta = await sharp(dst).metadata();
    // count unique colors
    const { data, info } = await sharp(dst).raw().toBuffer({ resolveWithObject: true });
    const set = new Set();
    const ch = info.channels;
    for (let i = 0; i < data.length; i += ch) {
      const r = data[i], g = data[i + 1], b = data[i + 2], a = ch >= 4 ? data[i + 3] : 255;
      set.add(((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
    }
    console.log(`${name}: format=${meta.format} channels=${meta.channels} uniqueColors=${set.size} size=${require('fs').statSync(dst).size}`);
  }
})();
