'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');

// 支持的图片扩展名 -> sharp 输出格式
const FORMATS = {
  '.png': 'png',
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.webp': 'webp',
  '.gif': 'gif',
  '.avif': 'avif',
  '.tif': 'tiff',
  '.tiff': 'tiff',
};

// 默认压缩参数（PNG 专用，FilesSetting 里缺失字段时兜底）
const DEFAULT_COMPRESS = {
  compressionLevel: 9,
  adaptiveFiltering: false,
  effort: 10,
};

// 各格式的默认压缩参数（保持原格式）
const FORMAT_OPTIONS = {
  png: DEFAULT_COMPRESS,
  jpeg: { quality: 80, mozjpeg: true },
  webp: { quality: 80 },
  avif: { quality: 50 },
  gif: {},
  tiff: { compression: 'lzw' },
};

function formatOf(filePath) {
  return FORMATS[path.extname(filePath).toLowerCase()];
}

function md5OfBuffer(buf) {
  return crypto.createHash('md5').update(buf).digest('hex');
}

// 流式计算文件 md5（用于跳过判断，避免整文件读入内存）
function md5OfFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('md5');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

// 构建某格式的 sharp 压缩参数；只有 PNG 会应用 FilesSetting 的 comparess。
function buildOptions(format, comparess) {
  const base = FORMAT_OPTIONS[format] || {};
  if (format === 'png' && comparess && typeof comparess === 'object') {
    return { ...base, ...comparess };
  }
  return { ...base };
}

// 从 buffer 压缩，返回压缩后的 buffer。
// 用 buffer 而非文件路径，是为了避免 Windows 下 sharp 持锁源文件、导致压缩后无法写回。
async function compressBuffer(inputBuffer, format, comparess) {
  if (!format) {
    throw new Error('不支持的图片格式');
  }

  // animated: true 让 sharp 读取全部帧（静态图无影响），检测动图以保留动画
  const pipeline = sharp(inputBuffer, { animated: true });
  const meta = await pipeline.metadata();
  const pages = meta.pages || 1;

  const options = buildOptions(format, comparess);
  if (pages > 1) options.animated = true;

  return pipeline[format](options).toBuffer();
}

module.exports = {
  FORMATS,
  DEFAULT_COMPRESS,
  formatOf,
  md5OfBuffer,
  md5OfFile,
  compressBuffer,
};
