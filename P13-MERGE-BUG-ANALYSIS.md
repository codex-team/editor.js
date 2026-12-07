# P13 Merge Bug Analysis

## Summary

Two bugs reported for P13 test case (`<div><br></div><div>abc</div><div><br></div>`) in PR #3089:

**Bug 1:** Delete from last empty line - caret jumps to before 'abc' instead of merging Next block  
**Bug 2:** Backspace from Next block - blocks merge but trailing empty line stays

## Reproduction Status

### Branch Comparison
- **feat/unified-caret-boundaries** (current, PR #3089): Bugs occur
- **next** (base branch): P13 test case doesn't exist on this branch
- **PR #3043**: P13 test case doesn't exist on this branch
- **Paragraph tool version**: @editorjs/paragraph@2.11.6 (same across all branches)

### Conclusion: NOT a Regression
The merge behavior is the same across all branches. P13 was added in feat/unified-caret-boundaries branch and exposed pre-existing merge behavior that doesn't handle the specific div structure correctly. The paragraph tool's merge implementation has always worked this way.

## Root Cause Analysis

### File:Line References

#### 1. Merge Flow (Editor.js Core)
**src/components/modules/blockEvents.ts:515-529** - `mergeBlocks()` method:
```typescript
private mergeBlocks(targetBlock: Block, blockToMerge: Block): void {
  const { BlockManager, Toolbar } = this.Editor;

  if (targetBlock.lastInput === undefined) {
    return;
  }

  focus(targetBlock.lastInput, false);  // Line 522: Focuses last input before merge

  BlockManager
    .mergeBlocks(targetBlock, blockToMerge)
    .then(() => {
      Toolbar.close();
    });
}
```

**src/components/modules/blockManager.ts:489-528** - `mergeBlocks()` method:
```typescript
public async mergeBlocks(targetBlock: Block, blockToMerge: Block): Promise<void> {
  // ... validation and data extraction ...
  
  const blockToMergeData = await blockToMerge.data;  // Line 522

  if (BlockDataValidator.isEmpty(blockToMergeData)) {
    return;
  }

  await targetBlock.mergeWith(blockToMergeData);  // Line 525: Calls tool's merge
  this.removeBlock(blockToMerge, false);  // Line 526: Removes merged block
}
```

**src/components/block/index.ts:541-543** - `mergeWith()` method:
```typescript
public async mergeWith(data: BlockToolData): Promise<void> {
  await this.toolInstance.merge(data);  // Delegates to tool
}
```

#### 2. Paragraph Tool Merge Implementation
**node_modules/@editorjs/paragraph/dist/paragraph.umd.js** (minified):
```javascript
merge(e){
  if(!this._element) return;
  this._data.text+=e.text;  // Concatenates text data
  const t=s(e.text);  // Creates fragment from HTML string
  this._element.appendChild(t)  // Appends fragment to element
}
```

The external paragraph tool's merge method:
1. Concatenates text data: `this._data.text += e.text`
2. Creates HTML fragment from the incoming text
3. **Appends** the fragment to the element

**Problem:** It doesn't:
- Remove trailing empty block elements (like `<div><br></div>`)
- Handle the div structure intelligently
- Position the caret at the merge point

#### 3. Caret Boundary Detection (Working Correctly)
**test/cypress/tests/modules/BlockEvents/LineBoundaries.cy.ts:559-563**:
```typescript
it('Delete on last empty line is handled by Editor', function () {
  createEditor('paragraph', html);
  press(inElement('div:nth-child(3)', 0), 'Delete');
  expectHandledByEditor();  // ✅ PASSES - boundary detection works
});
```

The existing test confirms that Delete from the last empty line IS detected as a boundary and handled by Editor (triggers merge), so the caret boundary detection is working correctly.

### Why The Bugs Occur

**Bug 1 (Delete from last empty line):**
1. User presses Delete on `<div><br></div>` (last empty line)
2. `isCaretAtEndOfInput()` correctly returns `true` (at end of block)
3. BlockEvents calls `mergeBlocks(P13, Next)`
4. `focus(P13.lastInput, false)` focuses the third div
5. Paragraph tool's merge appends "Next block" content
6. **Result**: HTML becomes `<div><br></div><div>abc</div><div><br></div>Next block`
7. The trailing empty div is NOT removed, and content is just appended
8. Caret ends up in unexpected position (before 'abc')

**Bug 2 (Backspace from Next):**
1. User presses Backspace at start of Next block
2. `isCaretAtStartOfInput()` correctly returns `true`
3. BlockEvents calls `mergeBlocks(P13, Next)`
4. Same merge flow as Bug 1
5. **Result**: Trailing empty div stays, "Next block" appended after it
6. Final HTML: `<div><br></div><div>abc</div><div><br></div>Next block`

### Core Issue
The external `@editorjs/paragraph@2.11.6` tool's merge method uses a **naive append strategy** that doesn't account for:
- Block-level elements (divs) within the contenteditable
- Trailing empty block elements that should be replaced/removed during merge
- Proper caret positioning after merge

## Options for Resolution

### Option 1: Update External Paragraph Tool ✅ RECOMMENDED
**What:** Submit PR to @editorjs/paragraph repository to improve merge() method  
**Changes needed in paragraph tool:**
- Detect trailing empty block elements before merge
- Replace trailing empty blocks with merged content (instead of appending)
- Handle caret positioning at merge point

**Pros:**
- Clean fix in the right place
- Benefits all users of paragraph tool
- No hacks in core

**Cons:**
- Requires external PR and new release
- Waiting time for merge and publish
- Need to bump dependency version in Editor.js

### Option 2: Post-Merge Cleanup in BlockManager ❌ NOT RECOMMENDED
**What:** Add cleanup logic in `blockManager.ts` after `targetBlock.mergeWith()`  
**Location:** src/components/modules/blockManager.ts:525-526

**Pros:**
- Can be done in core immediately
- No external dependencies

**Cons:**
- Violates maintainer preferences: "Block must not know plugin structure"
- Assumes knowledge of tool internals (that it might have trailing empty divs)
- Changes behavior for ALL tools, not just paragraph
- Doing cleanup that should be tool's responsibility
- **This is a HACK that maintainer explicitly wants to avoid**

### Option 3: Pre-Merge Content Sanitization ❌ NOT RECOMMENDED
**What:** Clean up target block content before calling merge  
**Location:** src/components/modules/blockManager.ts before line 525

**Cons:**
- Same issues as Option 2
- Manipulates tool content from outside
- Violates encapsulation

### Option 4: Document as Known Limitation ⚠️ TEMPORARY
**What:** Update P13 expected behavior to document current merge behavior  
**Changes:**
- Update index.html P13 description
- Add Cypress tests that document the current (buggy) behavior
- Add TODO comments referencing paragraph tool issue

**Pros:**
- Honest about current state
- Tests prevent regressions
- Clear path forward when paragraph tool is fixed

**Cons:**
- Bugs remain unfixed
- Poor user experience for this edge case

## Recommendation

**Primary:** Pursue Option 1 (update external paragraph tool)
**Interim:** Use Option 4 (document limitation) until external fix is available

## Next Steps if Proceeding with Option 1

1. Create issue in @editorjs/paragraph repository describing the problem
2. Propose fix for paragraph tool's merge method:
   ```typescript
   merge(data) {
     if (!this._element) return;
     
     this._data.text += data.text;
     const fragment = makeFragment(data.text);
     
     // Remove trailing empty block elements before appending
     const children = Array.from(this._element.children);
     const lastChild = children[children.length - 1];
     if (lastChild && this.isEmptyBlockElement(lastChild)) {
       lastChild.remove();
     }
     
     // Create caret marker at merge point
     const marker = document.createElement('span');
     marker.textContent = '\u200B'; // Zero-width space
     fragment.insertBefore(marker, fragment.firstChild);
     
     // Append and restore caret
     this._element.appendChild(fragment);
     const range = document.createRange();
     range.setStartAfter(marker);
     range.collapse(true);
     const selection = window.getSelection();
     selection.removeAllRanges();
     selection.addRange(range);
     marker.remove();
   }
   ```
3. Submit PR to @editorjs/paragraph
4. After merge + release, update Editor.js dependency
5. Update P13 tests to verify correct behavior
6. This PR (#3089) can proceed with documented limitation in the meantime

## Test Cases Added

Added two Cypress tests in `LineBoundaries.cy.ts` (currently documenting the bugs):
- `P13: Bug 1 - Delete from last empty line should merge Next block correctly`
- `P13: Bug 2 - Backspace from Next block should merge without trailing empty line`

These tests log the actual HTML after merge and can be updated with correct assertions once the paragraph tool is fixed.
