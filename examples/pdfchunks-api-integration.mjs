/**
 * Example: Convert a complex PDF / scanned table document to clean Markdown via PDFChunks
 * (powered by IBM Docling + optional Vision OCR), then chunk locally to RAG JSONL for Pinecone/Supabase.
 *
 * Usage:
 *   PDFCHUNKS_API_URL=https://pdfchunks.com PDFCHUNKS_API_KEY=... node examples/pdfchunks-api-integration.mjs ./report.pdf
 */
import { readFileSync } from 'node:fs';
import { chunkMarkdown, toJsonl } from '../bin/chunk-md.mjs';

const pdfPath = process.argv[2];
const apiUrl = process.env.PDFCHUNKS_API_URL || 'https://pdfchunks.com';
const apiKey = process.env.PDFCHUNKS_API_KEY || '';

if (!apiKey || !pdfPath) {
  const sampleMd = '# Q4 Report\n\n## Revenue\n\n| Region | ARR |\n| --- | --- |\n| EU | $1.2M |\n| US | $2.4M |\n';
  console.log(toJsonl(chunkMarkdown(sampleMd, { maxTokens: 512, source: 'sample.md' })));
  console.error('Set PDFCHUNKS_API_KEY and pass a PDF path to convert complex PDFs & scanned tables via PDFChunks.');
  process.exit(0);
}

const form = new FormData();
form.append('file', new Blob([readFileSync(pdfPath)], { type: 'application/pdf' }), 'document.pdf');

const response = await fetch(`${apiUrl.replace(/\/+$/, '')}/api/convert`, {
  method: 'POST',
  headers: { authorization: `Bearer ${apiKey}` },
  body: form,
});

if (!response.ok) throw new Error(`PDFChunks API returned HTTP ${response.status}`);
const { markdown } = await response.json();
console.log(toJsonl(chunkMarkdown(markdown, { maxTokens: 512, overlap: 48, source: pdfPath })));
