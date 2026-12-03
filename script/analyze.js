const sharp = require('sharp');

async function analyze(file) {
  const meta = await sharp(file).metadata();
  const info = {
    file,
    width: meta.width,
    height: meta.height,
    channels: meta.channels,
    hasAlpha: meta.hasAlpha,
    space: meta.space,
    depth: meta.depth,
    format: meta.format,
  };

  // 统计唯一颜色数（含 alpha，按 RGBA 值组合计数）
  const { data, info: rawInfo } = await sharp(file)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const uniqueColors = new Set();
  const uniqueOpaque = new Set();
  const hasSemiAlpha = { count: 0 };

  const channels = rawInfo.channels;
  for (let i = 0; i < data.length; i += channels) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = channels >= 4 ? data[i + 3] : 255;
    uniqueColors.add(((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
    if (a === 255) uniqueOpaque.add(((r << 16) | (g << 8) | b) >>> 0);
    if (a > 0 && a < 255) hasSemiAlpha.count++;
  }

  info.totalPixels = rawInfo.width * rawInfo.height;
  info.uniqueColorsRGBA = uniqueColors.size;
  info.uniqueOpaqueRGB = uniqueOpaque.size;
  info.semiTransparentPixels = hasSemiAlpha.count;
  return info;
}

(async () => {
  const files = process.argv.slice(2);
  for (const f of files) {
    try {
      const r = await analyze(f);
      console.log('\n' + JSON.stringify(r, null, 2));
    } catch (e) {
      console.error(`\n${f}: ERROR ${e.message}`);
    }
  }
})();
