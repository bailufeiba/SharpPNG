'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const { loadCompressData, loadFileSettings, saveCompressData, readJsonFile } = require('./config');
const { FORMATS, formatOf, md5OfBuffer, md5OfFile, compressBuffer } = require('./compress');

// 并发数（不超过 CPU 核心数，避免大图同时解码撑爆内存）
const CONCURRENCY = Math.max(1, Math.min(4, os.cpus().length));

// 统一路径分隔符为 "/"，与 config 里的 path 字段保持一致
function normalizePath(p) {
  return p.replace(/\\/g, '/');
}

async function walk(dir, skipDir) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDir && path.resolve(full) === path.resolve(skipDir)) continue;
      files.push(...(await walk(full, skipDir)));
    } else if (entry.isFile()) {
      if (FORMATS[path.extname(entry.name).toLowerCase()]) files.push(full);
    }
  }
  return files;
}

// 并发池：items 各自分配一个稳定的 0 基索引，顺序不重要
async function runPool(items, worker) {
  const results = new Array(items.length);
  let index = 0;
  const runner = async () => {
    while (index < items.length) {
      const i = index++;
      results[i] = await worker(items[i], i);
    }
  };
  const count = Math.min(CONCURRENCY, items.length);
  await Promise.all(Array.from({ length: count }, runner));
  return results;
}

// 删除文件后，向上级联删除空的父目录（停在 rootDir，不含 rootDir 本身）
async function removeEmptyParents(startDir, rootDir) {
  const root = path.resolve(rootDir);
  let dir = path.resolve(startDir);
  while (dir !== root && dir.startsWith(root + path.sep)) {
    let entries;
    try {
      entries = await fs.promises.readdir(dir);
    } catch (err) {
      break;
    }
    if (entries.length > 0) break;
    await fs.promises.rmdir(dir).catch(() => {});
    dir = path.dirname(dir);
  }
}

// -clearAll：清空 OUT_PNG 与压缩记录
async function clearAll(outDir, configDir) {
  await fs.promises.rm(outDir, { recursive: true, force: true });
  await fs.promises.mkdir(outDir, { recursive: true });
  saveCompressData(configDir, []);
  console.log('---------- 已清空 OUT_PNG 与压缩记录 ----------');
}

// -clear <相对路径>：删除 OUT_PNG 对应文件，级联清理空目录，并移除对应压缩记录
async function clearOne(relPath, outDir, configDir) {
  const target = normalizePath(relPath).replace(/^\/+/, '');
  const outRoot = path.resolve(outDir);
  const outPath = path.resolve(outDir, target);
  if (!target || outPath === outRoot || !outPath.startsWith(outRoot + path.sep)) {
    console.error(`非法路径: ${relPath}`);
    process.exit(1);
  }

  await fs.promises.rm(outPath, { force: true });
  await removeEmptyParents(path.dirname(outPath), outDir);

  const compressData = loadCompressData(configDir);
  const remaining = compressData.filter(
    (rec) => !(rec && typeof rec.path === 'string' && normalizePath(rec.path) === target)
  );
  saveCompressData(configDir, remaining);
  console.log(`---------- 已清除: ${target} ----------`);
}

async function main() {
  // config 与 OUT_PNG 固定在项目根目录（script 的上一级），不依赖 CWD
  const rootDir = path.join(__dirname, '..');
  const configDir = path.join(rootDir, 'config');
  const outDir = path.join(rootDir, 'OUT_PNG');

  // 解析命令行参数：支持 -clearAll / -clear <路径> / -ignore <文件>，其余位置参数为源目录
  const args = process.argv.slice(2);
  let command = null;
  let clearPath = null;
  let ignoreArg = null;
  let inputArg = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-clearAll') {
      command = '-clearAll';
    } else if (a === '-clear') {
      command = '-clear';
      clearPath = args[++i];
    } else if (a === '-ignore') {
      const file = args[++i];
      if (!file) {
        console.error('用法: -ignore 需要指定一个配置文件路径');
        process.exit(1);
      }
      ignoreArg = file;
    } else {
      inputArg = a;
    }
  }

  if (command === '-clearAll') {
    await clearAll(outDir, configDir);
    return;
  }
  if (command === '-clear') {
    if (!clearPath) {
      console.error('用法: node script/index.js -clear <相对路径>');
      process.exit(1);
    }
    await clearOne(clearPath, outDir, configDir);
    return;
  }

  if (!inputArg) {
    console.error('用法: node script/index.js <资源目录> [-ignore <忽略配置文件>]');
    console.error('      node script/index.js -clearAll');
    console.error('      node script/index.js -clear <相对路径>');
    console.error('示例: node script/index.js ./assets -ignore ignore.json');
    process.exit(1);
  }

  const inputDir = path.resolve(inputArg);
  const inputStat = await fs.promises.stat(inputDir).catch(() => null);
  if (!inputStat || !inputStat.isDirectory()) {
    console.error(`错误: 目录不存在: ${inputDir}`);
    process.exit(1);
  }

  await fs.promises.mkdir(outDir, { recursive: true });

  // 读取忽略列表（-ignore 指定，相对源目录解析；命中则跳过压缩）
  const ignoreSet = new Set();
  if (ignoreArg) {
    const ignoreFile = path.resolve(inputDir, ignoreArg);
    let ignoreData;
    try {
      ignoreData = readJsonFile(ignoreFile);
    } catch (err) {
      console.error(`错误: 忽略配置文件读取失败: ${ignoreFile}`);
      process.exit(1);
    }
    const list = ignoreData && Array.isArray(ignoreData.ignore) ? ignoreData.ignore : [];
    for (const p of list) {
      if (typeof p === 'string') ignoreSet.add(normalizePath(p));
    }
  }

  // 1. 读取压缩信息与压缩设置
  const compressData = loadCompressData(configDir);
  const fileSettings = loadFileSettings(configDir);
  console.log('---------- Readed FilesCompressData.json ----------');

  const recordByPath = new Map();
  for (const rec of compressData) {
    if (rec && typeof rec.path === 'string') recordByPath.set(normalizePath(rec.path), rec);
  }
  const settingByPath = new Map();
  for (const setting of fileSettings) {
    if (setting && typeof setting.path === 'string') settingByPath.set(normalizePath(setting.path), setting);
  }

  // 2. 遍历源目录，收集图片（跳过 OUT_PNG，防止二次压缩自己）
  const files = await walk(inputDir, outDir);

  // 3. 计算需要压缩的文件：
  //    找不到记录，或源文件 md5 与 src_md5 / out_md5 都不同 -> 需要压缩
  const toCompress = [];
  for (const file of files) {
    const rel = normalizePath(path.relative(inputDir, file));
    if (ignoreSet.has(rel)) continue; // 命中忽略列表，跳过压缩
    const rec = recordByPath.get(rel);
    if (!rec) {
      toCompress.push({ file, rel });
      continue;
    }
    const md5 = await md5OfFile(file);
    if (md5 !== rec.src_md5 && md5 !== rec.out_md5) {
      toCompress.push({ file, rel, md5 });
    }
  }

  const total = toCompress.length;
  if (total === 0) {
    console.log('---------- 没有需要压缩的文件 ----------');
  } else {
    console.log('---------- 开始压缩 ----------');
  }

  // 4. 并发压缩、更新记录、写回源目录
  await runPool(toCompress, async (item, index) => {
    const i = index + 1;
    const { file, rel, md5: srcMd5 } = item;
    console.log(`正在压缩: ${i}/${total} ${rel}`);

    const outPath = path.join(outDir, rel);
    await fs.promises.mkdir(path.dirname(outPath), { recursive: true });

    const format = formatOf(file);
    const setting = settingByPath.get(rel);
    try {
      // 用 buffer 读入，避免 sharp 直接打开源文件导致 Windows 文件锁、无法写回
      const srcBuf = await fs.promises.readFile(file);
      const outBuf = await compressBuffer(srcBuf, format, setting && setting.comparess);

      await fs.promises.writeFile(outPath, outBuf);
      const outMd5 = md5OfBuffer(outBuf);
      const finalSrcMd5 = srcMd5 || md5OfBuffer(srcBuf);

      // 更新压缩记录（有则改，无则新增）
      let rec = recordByPath.get(rel);
      if (!rec) {
        rec = { path: rel, src_md5: finalSrcMd5, out_md5: outMd5 };
        recordByPath.set(rel, rec);
        compressData.push(rec);
      } else {
        rec.src_md5 = finalSrcMd5;
        rec.out_md5 = outMd5;
      }

      // 写回源目录，保持原有文件名与目录结构
      await fs.promises.writeFile(file, outBuf);
      console.log(`压缩完成: ${i}/${total} ${rel}`);
    } catch (err) {
      console.log(`压缩失败: ${rel}`);
    }
  });

  // 5. 写出压缩记录
  saveCompressData(configDir, compressData);
  console.log('======= All Files Compress Completed =======');
}

main().catch((err) => {
  console.error('发生未预期错误:', err);
  process.exit(1);
});
