const sharp = require('sharp');

// 按 Card 尺寸(216x396)把图集切块，统计每块唯一颜色数并求和，
// 以此量化"整图共享一个 256 色板"带来的颜色预算被摊薄的程度。
async function tileColors(file, tw, th) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const perTile = [];
  for (let ty = 0; ty < height; ty += th) {
    for (let tx = 0; tx < width; tx += tw) {
      const set = new Set();
      for (let y = ty; y < Math.min(ty + th, height); y++) {
        for (let x = tx; x < Math.min(tx + tw, width); x++) {
          const i = (y * width + x) * channels;
          const r = data[i], g = data[i + 1], b = data[i + 2], a = channels >= 4 ? data[i + 3] : 255;
          set.add(((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
        }
      }
      if (set.size > 0) perTile.push(set.size);
    }
  }
  const total = perTile.reduce((s, n) => s + n, 0);
  return { tileCount: perTile.length, sumUnique: total, maxTile: Math.max(...perTile), avgTile: Math.round(total / perTile.length) };
}

(async () => {
  const atlas = 'C:/Users/user/Desktop/tmp/test/Lobby_atlas9.png';
  const card = 'C:/Users/user/Desktop/tmp/test/Card_1015.png';
  const a = await tileColors(atlas, 216, 396);
  const c = await tileColors(card, 216, 396);
  console.log('图集 按216x396切块:', JSON.stringify(a));
  console.log('单卡 按216x396切块:', JSON.stringify(c));
  console.log('=> 图集若逐卡量化需要的总色数约', a.sumUnique, '，而共享色板只有 256');
})();
