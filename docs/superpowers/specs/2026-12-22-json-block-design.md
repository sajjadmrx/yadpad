# JSON block

## Intent
Read JSON (API responses, config snippets) comfortably inside a note.

## Approaches
1. **A JSON block in the note (chosen).** Saved with the note; touches storage, search and AI context.
2. A separate viewer window: simpler, but nothing is kept.
3. "View as tree" on selected text: no new block type, but needs a selection every time.

## Design
- Added from the style menu (`Ctrl+/`), next to Table. Stored as `{ json: "<text exactly as typed>" }`.
- Pasting a JSON object or list into plain text creates the block by itself; `Ctrl+Z` straight after
  turns it back into text.
- Tree view: objects and arrays collapse and expand, values coloured by type.
- Text view: paste and edit. Format re-indents without rewriting any value (long numbers and
  duplicate keys survive).
- Invalid JSON stays as typed, with the line and column of the first error.
- Always left to right. Library search and the assistant's note context include the text.

## Not now
Editing values in the tree, JSONPath, opening `.json` files.
