import React from "react";
import { isGroupNode, sortNodesForRender, visualGroupRect } from "../canvas/groups.mjs";

export function SearchPanel({
  searchQuery,
  setSearchQuery,
  searchResults,
  focusSearchResult,
  onClose,
  copy,
  text,
}) {
  return (
    <section className="search-panel">
      <div className="search-input">
        <span>{"⌕"}</span>
        <input
          autoFocus
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder={text("searchPlaceholder")}
        />
        <small>{"Esc"}</small>
        <button type="button" className="search-close-mobile" aria-label={text("close")} onClick={onClose}>{"×"}</button>
      </div>
      <div className="search-results">
        {searchResults.length ? searchResults.map((node) => (
          <button key={node.id} onClick={() => focusSearchResult(node)}>
            <span className={`result-dot ${node.type}`} />
            <div>
              <strong>{node.title}</strong>
              <small>{node.prompt || node.content}</small>
            </div>
            <em>{node.model || copy.idea}</em>
          </button>
        )) : <p>{text("noResults")}</p>}
      </div>
      <footer>
        {searchResults.length} {text("results")}
        <span className="search-kbd-hint">{" · Ctrl K"}</span>
      </footer>
    </section>
  );
}

export function LibraryPanel({
  libraryItems,
  libraryUploadRef,
  nodes,
  branchSource,
  addAttachments,
  setRootComposerOpen,
  openLibraryItem,
  focusSearchResult,
  addLibraryItemToInput,
  removeLibraryItem,
  onClose,
  tr,
  text,
}) {
  return (
    <section className="library-panel">
      <header>
        <div>
          <span>{text("currentCanvas")}</span>
          <h2>{text("library")}</h2>
        </div>
        <button aria-label={text("close")} onClick={onClose}>{"×"}</button>
      </header>
      <div className="library-upload">
        <button onClick={() => libraryUploadRef.current?.click()}>{text("uploadCurrent")}</button>
        <input
          ref={libraryUploadRef}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            addAttachments(event);
            if (nodes.length && !branchSource) setRootComposerOpen(true);
          }}
        />
        <span>{tr("图片、PDF、文本、代码及常见文件", "Images, PDFs, text, code, and common files")}</span>
      </div>
      <div className="library-list">
        {libraryItems.length ? libraryItems.map((item) => (
          <article key={`${item.nodeId || "draft"}-${item.id}`}>
            <button className="library-preview" onClick={() => openLibraryItem(item)}>
              {item.dataUrl?.startsWith("data:image/")
                ? <img src={item.dataUrl} alt="" />
                : <span>{item.name.split(".").pop()?.slice(0, 5).toUpperCase() || "FILE"}</span>}
            </button>
            <div>
              <strong>{item.name}</strong>
              <small>{item.nodeTitle} · {Math.max(1, Math.ceil((item.size || item.text?.length || 0) / 1024))} {"KB"}</small>
            </div>
            <div className="library-actions">
              {item.nodeId && (
                <button onClick={() => { focusSearchResult(nodes.find((node) => node.id === item.nodeId)); onClose(); }}>
                  {tr("定位", "Locate")}
                </button>
              )}
              <button onClick={() => addLibraryItemToInput(item)}>{tr("使用", "Use")}</button>
              <button className="remove" onClick={() => removeLibraryItem(item)}>{tr("移除", "Remove")}</button>
            </div>
          </article>
        )) : <p>{text("libraryEmpty")}</p>}
      </div>
      <footer>
        {libraryItems.length} {tr("项资料", "items")} · {tr("文件随当前画布保存", "Files are saved with the current canvas")}
      </footer>
    </section>
  );
}

export function CanvasMiniMap({
  visibleNodes,
  nodeSizes,
  selectedIds,
  miniBounds,
  withInspector,
  onNavigate,
  text,
}) {
  return (
    <section className={`minimap ${withInspector ? "with-inspector" : ""}`} onPointerDown={onNavigate} aria-label={text("minimap")}>
      <div className="minimap-stage">
        {sortNodesForRender(visibleNodes, nodeSizes).map((node) => {
          const box = visualGroupRect(node, nodeSizes);
          return (
            <i
              key={node.id}
              className={`${isGroupNode(node) ? "group" : ""} ${node.collapsed ? "collapsed" : ""} ${selectedIds.has(node.id) ? "selected" : ""}`}
              style={{
                left: `${((box.x - miniBounds.minX) / miniBounds.width) * 100}%`,
                top: `${((box.y - miniBounds.minY) / miniBounds.height) * 100}%`,
                width: `${Math.max(3, (box.width / miniBounds.width) * 100)}%`,
                height: `${Math.max(3, (box.height / miniBounds.height) * 100)}%`,
              }}
            />
          );
        })}
      </div>
      <span>{text("navigate")}</span>
    </section>
  );
}

export function MergeWorkbench({
  selectedIds,
  selectedId,
  nodes,
  mergeGoal,
  setMergeGoal,
  mergeGoalLabel,
  onClose,
  onCreateMergedBranch,
  tr,
}) {
  return (
    <section className="merge-workbench">
      <header>
        <div>
          <small>{tr("合并工作台", "Merge workspace")}</small>
          <strong>{tr(`${selectedIds.size} 个节点将作为显式上下文`, `${selectedIds.size} nodes will be explicit context`)}</strong>
        </div>
        <button onClick={onClose}>{"×"}</button>
      </header>
      <div className="merge-goals">
        {["综合结论", "并列比较", "找出冲突", "制定行动"].map((goal) => (
          <button key={goal} className={mergeGoal === goal ? "active" : ""} onClick={() => setMergeGoal(goal)}>
            {mergeGoalLabel(goal)}
          </button>
        ))}
      </div>
      <div className="merge-items">
        {[...selectedIds].map((id, index) => {
          const node = nodes.find((item) => item.id === id);
          return node && <span key={id}><i>{index + 1}</i>{node.title}</span>;
        })}
      </div>
      <footer>
        <small>{tr("第一个选中节点为起点；其余节点只会附加到这一次新分支的上下文，不会改写原节点关系。", "The first node is the starting point. Other nodes add context to this branch only; existing links stay unchanged.")}</small>
        <button onClick={() => onCreateMergedBranch(selectedId)}>{tr("创建合并分支", "Create merged branch")}</button>
      </footer>
    </section>
  );
}

export function RelationEditorPopover({
  editingRelation,
  closing,
  onChangeType,
  onRemove,
  onDone,
  tr,
}) {
  return (
    <div className={`relation-editor-popover ${closing ? "closing" : ""}`}>
      <span>
        {tr("正在编辑", "Editing ")}
        {editingRelation.type === "merge" ? tr("合并", "merge") : tr("引用", "reference")}
        {tr("连线", " link")}
      </span>
      <div>
        {[["reference", tr("引用", "Reference")], ["merge", tr("合并", "Merge")]].map(([type, label]) => (
          <button key={type} className={editingRelation.type === type ? "active" : ""} onClick={() => onChangeType(type)}>
            {label}
          </button>
        ))}
        <button className="remove" onClick={onRemove}>{tr("删除", "Delete")}</button>
      </div>
      <button className="relation-cancel" onClick={onDone}>{tr("完成", "Done")}</button>
    </div>
  );
}
