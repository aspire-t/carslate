import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, FIELD_MAP, GLOSSARY } from '@carcompare/data';

const FORBIDDEN = /推荐|最好|最优|值得|更强|更划算|必买/;

test('词典覆盖 FIELDS 中每个字段，且三条解读文本非空', () => {
  for (const field of FIELDS) {
    const entry = GLOSSARY[field.key];
    assert.ok(entry, `缺少字段 ${field.key} 的词条`);
    assert.equal(entry.key, field.key);
    assert.equal(entry.label, field.label, `${field.key} 的词条 label 应与字段 label 一致`);
    for (const prop of ['definition', 'measurement', 'impact'] as const) {
      assert.equal(typeof entry[prop], 'string', `${field.key}.${prop} 应为字符串`);
      assert.ok(entry[prop].trim().length > 0, `${field.key}.${prop} 不应为空`);
    }
  }
});

test('词典不包含 FIELDS 之外的词条', () => {
  for (const key of Object.keys(GLOSSARY)) {
    assert.ok(FIELD_MAP.has(key), `词条 ${key} 不是已定义字段`);
  }
});

test('词典文本只陈述事实，不含倾向性用语', () => {
  for (const [key, entry] of Object.entries(GLOSSARY)) {
    for (const prop of ['definition', 'measurement', 'impact'] as const) {
      assert.ok(!FORBIDDEN.test(entry[prop]), `${key}.${prop} 含倾向性用语：${entry[prop]}`);
    }
  }
});
