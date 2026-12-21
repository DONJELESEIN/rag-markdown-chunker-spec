import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  CHUNKER_SPEC,
  estimateTokens,
  chunkMarkdown,
  toJsonl,
} from '../bin/chunk-md.mjs';

test('CHUNKER_SPEC exposes 256, 512, and 1024 presets and vector store mappings', () => {
  const budgets = CHUNKER_SPEC.token_budget_presets.map((p) => p.max_tokens);
  assert.deepEqual(budgets, [256, 512, 1024]);
  for (const store of ['langchain', 'llamaindex', 'pinecone', 'supabase_pgvector']) {
    assert.ok(CHUNKER_SPEC.vector_store_mappings[store], `missing ${store}`);
  }
});

test('chunkMarkdown tracks hierarchical H1 > H2 > H3 breadcrumbs accurately', () => {
  const md = [
    '# Enterprise Handbook',
    'Intro overview paragraph.',
    '## Security',
    '### Encryption at Rest',
    'All customer keys use AES-256-GCM.',
    '## Billing',
    'Invoices are issued monthly.',
  ].join('\n\n');

  const chunks = chunkMarkdown(md, { maxTokens: 512, source: 'handbook.md' });
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].section_path, 'Enterprise Handbook');
  assert.equal(chunks[1].section_path, 'Enterprise Handbook > Security > Encryption at Rest');
  assert.deepEqual(chunks[1].breadcrumbs, ['Enterprise Handbook', 'Security', 'Encryption at Rest']);
  assert.equal(chunks[2].section_path, 'Enterprise Handbook > Billing');
});

test('chunkMarkdown preserves Markdown tables and repeats headers on oversized tables', () => {
  const rows = Array.from({ length: 24 }, (_, idx) => `| SKU-${idx + 1} | Enterprise Cloud Plan Tier ${idx + 1} | $${(idx + 1) * 99} |`);
  const md = ['# Pricing', '## Plans', '| SKU | Plan Description | Price |', '| --- | --- | --- |', ...rows].join('\n');

  const chunks = chunkMarkdown(md, { maxTokens: 120, overlap: 0, source: 'pricing.md' });
  assert.ok(chunks.length >= 2, 'oversized table should split cleanly');
  for (const chunk of chunks) {
    assert.equal(chunk.has_table, true);
    assert.ok(chunk.content.includes('| SKU | Plan Description | Price |'), 'header must repeat on every table slice');
    assert.ok(chunk.content.includes('| --- | --- | --- |'));
  }
});

test('chunkMarkdown supports 256/512/1024 token budgets, overlap, and valid JSONL output', () => {
  const longPara = Array.from({ length: 420 }, (_, i) => `token${i}`).join(' ');
  const md = `# Architecture\n\n${longPara}\n`;

  const chunks256 = chunkMarkdown(md, { maxTokens: 256, overlap: 32, source: 'arch.md' });
  const chunks1024 = chunkMarkdown(md, { maxTokens: 1024, overlap: 64, source: 'arch.md' });
  assert.ok(chunks256.length >= 2);
  assert.equal(chunks1024.length, 1);
  assert.ok(chunks256[1].content.includes('token230'), 'overlap window should carry trailing tokens forward');

  const jsonl = toJsonl(chunks256);
  const parsed = jsonl.split('\n').map((line) => JSON.parse(line));
  assert.equal(parsed.length, chunks256.length);
  assert.ok(estimateTokens(parsed[0].content) > 0);
});

test('CLI emits valid RAG JSONL records from a Markdown file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chunk-md-cli-'));
  try {
    const mdPath = join(dir, 'guide.md');
    writeFileSync(mdPath, '# API Guide\n\n## Auth\n\nUse Bearer tokens.\n\n| Header | Required |\n| --- | --- |\n| Authorization | Yes |\n');
    const stdout = execFileSync(process.execPath, ['bin/chunk-md.mjs', mdPath, '--max-tokens', '256', '--overlap', '32'], { encoding: 'utf8' });
    const records = stdout.trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(records.length, 1);
    assert.equal(records[0].section_path, 'API Guide > Auth');
    assert.equal(records[0].has_table, true);
    assert.equal(records[0].metadata.source, 'guide.md');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
