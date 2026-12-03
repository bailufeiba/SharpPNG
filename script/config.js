'use strict';

const fs = require('fs');
const path = require('path');

// 宽松解析 JSON：容忍对象/数组结尾前多余的逗号。
function parseJson(text) {
  text = text.trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    // 去掉尾逗号后重试（兼容手工编辑残留的 `},` 结尾）
    return JSON.parse(text.replace(/,\s*([}\]])/g, '$1'));
  }
}

// 读取 JSON 数组；文件不存在或内容为空时返回 []。
function readJsonArray(filePath) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    return [];
  }
  const data = parseJson(text);
  return Array.isArray(data) ? data : [];
}

// 读取 JSON 文件；文件不存在或解析失败时抛错（用于 -ignore 指定的文件）。
function readJsonFile(filePath) {
  return parseJson(fs.readFileSync(filePath, 'utf8'));
}

function loadCompressData(configDir) {
  return readJsonArray(path.join(configDir, 'FilesCompressData.json'));
}

function loadFileSettings(configDir) {
  return readJsonArray(path.join(configDir, 'FilesSetting.json'));
}

function saveCompressData(configDir, data) {
  fs.mkdirSync(configDir, { recursive: true });
  const filePath = path.join(configDir, 'FilesCompressData.json');
  fs.writeFileSync(filePath, JSON.stringify(data, null, 4) + '\n', 'utf8');
}

module.exports = {
  loadCompressData,
  loadFileSettings,
  saveCompressData,
  readJsonFile,
};
