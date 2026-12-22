# JSON Block Implementation Plan

> **For agentic workers:** use superpowers:executing-plans. Inline, no subagents, no commits unless asked.

**Goal:** a JSON block with tree and text views inside a note.

**Architecture:** `ui/json.js` holds a small parser that keeps each literal as written, a
re-indenter, and the block's DOM. Existing files only learn that the block exists.

**Spec:** `docs/superpowers/specs/2026-12-22-json-block-design.md`

## Global Constraints
- No runtime dependencies. UI strings exist in all five `ui/lang` files.
- The stored text changes only when the person types or presses Format.

## Review Focus
- Long integers and duplicate keys survive Format.
- Very deep nesting reports an error instead of crashing.
- Thousands of items do not freeze the tree (500 shown at a time).
- Persian strings read correctly inside the left-to-right block.
- Empty block opens in Text view.

## Task 1: Parser and formatter
- `parse(text) -> {ok:true, node} | {ok:false, line, column}`; node is
  `{type, raw}` or `{type:'object'|'array', children:[{key, value}]}`.
- `format(node) -> string` (two-space indent).
- Tests in `json.test.cjs`, run with `node --test json.test.cjs`.

## Task 2: The block in a note
- `yadBlocks.insertJson(n, i, pos) -> index`; library search and `noteText` include `block.json`.
- `yadJson.render(block, {changed, remove, leave}) -> {element, focus(dir)}`.
- `app.js` renders it; menu entry; strings; `ui/json.css`.

## Task 3: Verify
- Biome and `scripts/style` on the new files, `bun run test`, try it in the running app.
