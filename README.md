# rag-markdown-chunker-spec

> **Open-source starter Markdown chunker & public 2026 RAG JSONL specification** — zero-dependency Node.js 22+ CLI & ESM library for heading-aware, table-preserving Markdown → RAG JSONL chunking with `H1 > H2 > H3` breadcrumbs and `256/512/1024` token budgets.
>
> For **complex multi-column PDF, scanned document, and nested table extraction into clean Markdown, RAG JSON, and CSV** (powered by IBM Docling + Vision OCR fallback), use **[DocReady RAG](https://docreadyrag.com)**.

## What This Starter Repo Includes

- **`bin/chunk-md.mjs`** (~170 lines, zero dependencies):
  - **Hierarchical breadcrumbs (`H1 > H2 > H3`)** attached to every chunk (`section_path`, `breadcrumbs`, and inline `[Section]` context header)
  - **Table-preserving & code-preserving splitting**: never tears apart Markdown pipe tables or fenced code blocks; if an oversized table exceeds `--max-tokens`, repeats the header row + separator on every split chunk
  - **Configurable budgets & overlap**: supports `256`, `512`, `1024`, or custom token targets and overlap windows
  - **Vector-store-ready JSONL output**: clean records ready for **LangChain**, **LlamaIndex**, **Pinecone**, and **Supabase pgvector**
- **`data/rag-chunking-benchmarks-2026.json`**: Open MIT-licensed JSON specification of recommended `256 / 512 / 1024` presets and field mappings across major RAG frameworks and vector databases.
- **`examples/docready-api-integration.mjs`**: Sample pipeline extracting complex PDFs via DocReady RAG and streaming RAG JSONL locally.

## Quick Start

Requires **Node.js 22+** (zero external packages).

```bash
# Chunk a Markdown file with default 512-token budget & 48-token overlap (JSONL stdout)
node bin/chunk-md.mjs ./docs/handbook.md > chunks.jsonl

# Precision 256-token budget for dense Q&A / reranking
node bin/chunk-md.mjs ./docs/handbook.md --max-tokens 256 --overlap 32

# Pretty-printed JSON array for inspection
node bin/chunk-md.mjs ./docs/handbook.md --max-tokens 1024 --pretty
```

### Example JSONL Record

```json
{"id":"handbook-md#0","chunk_index":0,"section_path":"API Guide > Auth","breadcrumbs":["API Guide","Auth"],"token_estimate":24,"has_table":true,"content":"[API Guide > Auth]\nUse Bearer tokens.\n\n| Header | Required |\n| --- | --- |\n| Authorization | Yes |","metadata":{"source":"guide.md","max_tokens":256,"overlap":32}}
```

## Starter Utility vs. DocReady RAG (Full Platform)

| Capability | `rag-markdown-chunker-spec` (MIT Starter) | [DocReady RAG](https://docreadyrag.com) (Paid SaaS) |
| --- | :---: | :---: |
| Heading-aware (`H1 > H2 > H3`) Markdown → RAG JSONL chunking | Included | Included |
| Table-preserving splitting with header repetition | Included | Included |
| Open 2026 RAG JSONL spec & vector store mapping dataset | Included | Continuously updated |
| Complex multi-column PDF, DOCX & table layout extraction (IBM Docling) | — | Included |
| Vision OCR fallback for scanned / image-only PDFs | — | Included |
| Batch document studio, CSV table export & API pipelines | — | Included |

## Verification

```bash
npm run check
npm test
```

## License

MIT — see [LICENSE](./LICENSE).
