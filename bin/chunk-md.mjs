#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SPEC_PATH = new URL('../data/rag-chunking-benchmarks-2026.json', import.meta.url);
export const CHUNKER_SPEC = JSON.parse(readFileSync(SPEC_PATH, 'utf8'));

export function estimateTokens(text = '') {
  const trimmed = String(text).trim();
  if (!trimmed) return 0;
  const words = trimmed.split(/\s+/).length;
  return Math.max(words, Math.ceil(trimmed.length / 4));
}

function isTableRow(line) {
  return /^\s*\|.+\|\s*$/.test(line);
}

function isTableSeparator(line) {
  return /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(line);
}

function parseBlocks(markdown) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  const stack = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      const level = heading[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, text: heading[2].trim() });
      i++; continue;
    }
    if (!line.trim()) { i++; continue; }

    const breadcrumbs = stack.map((h) => h.text);
    if (/^```/.test(line.trim())) {
      const buf = [line]; i++;
      while (i < lines.length) { buf.push(lines[i]); if (/^```/.test(lines[i].trim())) { i++; break; } i++; }
      blocks.push({ type: 'code', text: buf.join('\n'), breadcrumbs });
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const buf = [line, lines[i + 1]]; i += 2;
      while (i < lines.length && isTableRow(lines[i])) { buf.push(lines[i]); i++; }
      blocks.push({ type: 'table', text: buf.join('\n'), breadcrumbs });
      continue;
    }
    const para = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^#{1,6}\s+/.test(lines[i]) && !/^```/.test(lines[i].trim()) && !(isTableRow(lines[i]) && i + 1 < lines.length && isTableSeparator(lines[i + 1]))) {
      para.push(lines[i]); i++;
    }
    blocks.push({ type: 'paragraph', text: para.join('\n'), breadcrumbs });
  }
  return blocks;
}

function splitOversizedTable(tableText, maxTokens) {
  const [header, sep, ...rows] = tableText.split('\n');
  const prefix = `${header}\n${sep}`;
  const slices = [];
  let cur = [prefix];
  for (const row of rows) {
    const candidate = [...cur, row].join('\n');
    if (cur.length > 1 && estimateTokens(candidate) > maxTokens) {
      slices.push(cur.join('\n'));
      cur = [prefix, row];
    } else {
      cur.push(row);
    }
  }
  if (cur.length > 1) slices.push(cur.join('\n'));
  return slices.length ? slices : [tableText];
}

function splitLongText(text, maxTokens, overlap) {
  const words = text.split(/\s+/);
  const step = Math.max(1, maxTokens - Math.min(overlap, Math.floor(maxTokens / 2)));
  const out = [];
  for (let start = 0; start < words.length; start += step) {
    out.push(words.slice(start, start + maxTokens).join(' '));
    if (start + maxTokens >= words.length) break;
  }
  return out;
}

export function chunkMarkdown(markdown, { maxTokens = 512, overlap = 48, source = 'document.md' } = {}) {
  const budget = Math.max(32, Number(maxTokens) || 512);
  const ov = Math.max(0, Math.min(Number(overlap) || 0, Math.floor(budget / 2)));
  const blocks = parseBlocks(markdown);
  const chunks = [];
  let curParts = [], curCrumbs = [], curHasTable = false;

  const flush = () => {
    const body = curParts.join('\n\n').trim();
    if (!body) return;
    const sectionPath = curCrumbs.join(' > ') || 'Document';
    const content = curCrumbs.length ? `[${sectionPath}]\n${body}` : body;
    chunks.push({
      id: `${source.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()}#${chunks.length}`,
      chunk_index: chunks.length,
      section_path: sectionPath,
      breadcrumbs: [...curCrumbs],
      token_estimate: estimateTokens(content),
      has_table: curHasTable,
      content,
      metadata: { source, max_tokens: budget, overlap: ov },
    });
    curParts = []; curHasTable = false;
  };

  for (const block of blocks) {
    const sameSection = block.breadcrumbs.join(' > ') === curCrumbs.join(' > ');
    if (curParts.length && !sameSection) flush();
    curCrumbs = block.breadcrumbs;

    const pieces = block.type === 'table' && estimateTokens(block.text) > budget
      ? splitOversizedTable(block.text, budget)
      : block.type === 'paragraph' && estimateTokens(block.text) > budget
        ? splitLongText(block.text, budget, ov)
        : [block.text];

    for (const piece of pieces) {
      const candidate = [...curParts, piece].join('\n\n');
      if (curParts.length && estimateTokens(candidate) > budget) {
        const tailWords = ov > 0 && !curHasTable ? curParts.join(' ').split(/\s+/).slice(-ov).join(' ') : '';
        flush();
        if (tailWords && block.type === 'paragraph') curParts.push(tailWords);
      }
      curParts.push(piece);
      if (block.type === 'table') curHasTable = true;
    }
  }
  flush();
  return chunks;
}

export function toJsonl(chunks) {
  return chunks.map((c) => JSON.stringify(c)).join('\n');
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(`rag-markdown-chunker-spec (MIT Starter CLI by DocReady RAG)\n\nUsage:\n  chunk-md <file.md> [--max-tokens 256|512|1024] [--overlap 48] [--pretty]\n\nParse complex PDFs, multi-column tables & scanned docs to clean Markdown + RAG JSONL: https://docreadyrag.com`);
    return;
  }
  const valFlags = new Set(['--max-tokens', '--overlap']);
  const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? Number(args[i + 1]) : fallback; };
  const file = args.find((a, i) => !a.startsWith('--') && !valFlags.has(args[i - 1]));
  if (!file) throw new Error('Missing Markdown file path. Run with --help for usage.');
  const md = file === '-' ? readFileSync(0, 'utf8') : readFileSync(resolve(file), 'utf8');
  const chunks = chunkMarkdown(md, {
    maxTokens: flag('--max-tokens', 512),
    overlap: flag('--overlap', 48),
    source: file === '-' ? 'stdin.md' : basename(file),
  });
  console.log(args.includes('--pretty') ? JSON.stringify(chunks, null, 2) : toJsonl(chunks));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (err) { console.error(`Error: ${err.message}`); process.exitCode = 1; }
}
