import React from "react";
import { ContextMenu } from "./ContextMenu.jsx";
import { groupAccentColor } from "../cards/GroupFrame.jsx";
import { resolveMenuTargetNodes, sharedNodeColor, recolorNodes } from "./contextMenuHelpers.mjs";
import {
  containedCardCount,
  enclosingGroupsFor,
  isGroupNode,
} from "../canvas/groups.mjs";
import { detachParent } from "../canvas/parents.mjs";
import { canEditCard } from "../cards/interaction-policy.mjs";

export function CanvasContextMenus({ ctx }) {
  const {
    contextMenu,
    closeMenu,
    nodes,
    nodeSizes,
    graph,
    selectedIds,
    collapsedIds,
    quickCopy,
    NODE_COLORS,
    colorLabel,
    copy,
    tr,
    say,
    setNodes,
    setSelectedId,
    setSelectedIds,
    setInspectorOpen,
    setEditingGroupId,
    setMergeWorkbench,
    setRemovingRelation,
    selectNode,
    createQuickIdea,
    createGroupFrame,
    detachFromGroup,
    deleteSelection,
    commitRelation,
    copySelectedNodes,
    recolorGroup,
    toggleGroupCollapse,
    toggleGroupLock,
    toggleGroupAutoFit,
    cycleGroupBorderStyle,
    fitGroupToCards,
    selectGroupContents,
    openInspector,
    openThread,
    unpackGroupToCard,
    deleteGroupWithCards,
    startBranch,
    startEditingNode,
    packSubtreeAsGroup,
    toggleCollapse,
    enterMobileSelectMode,
    startNewAtPoint,
    copyCanvasLink,
    copyCanvasNameLink,
    fitView,
    autoLayout,
    openChatMode,
    canvases,
    setEditingCanvasId,
    duplicateBrowserCanvas,
    closeCanvas,
    switchCanvas,
    createCanvas,
    openSearch,
    openSettings,
    notify,
  } = ctx;

  if (!contextMenu) return null;

  const openKey = `${contextMenu.kind}:${contextMenu.nodeId || contextMenu.canvasId || contextMenu.sourceId || contextMenu.childId || ""}:${contextMenu.x}:${contextMenu.y}:${contextMenu.openedAt || 0}`;

  if (contextMenu.kind === "selection") {
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel={tr("文本操作", "Text actions")}
        sections={[
          [
            {
              id: "sel-copy",
              icon: "copy",
              label: tr("复制选中内容", "Copy selection"),
              shortcut: "Ctrl+C",
              onSelect: () => {
                navigator.clipboard?.writeText?.(contextMenu.text || "").then(
                  () => notify?.(tr("已复制", "Copied")),
                  () => {},
                );
              },
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  if (contextMenu.kind === "chrome") {
    const label = say || tr;
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel="Wendaflow"
        sections={[
          [
            createCanvas && {
              id: "chrome-new-canvas",
              icon: "plus",
              label: label("新建画布", "New canvas"),
              onSelect: () => createCanvas(),
            },
            {
              id: "chrome-new-node",
              icon: "branch",
              label: label("新建卡片", "New card"),
              onSelect: () => startNewAtPoint?.(null),
            },
          ],
          [
            openSearch && {
              id: "chrome-search",
              icon: "search",
              label: tr("跨画布搜索", "Global search"),
              shortcut: "Ctrl+K",
              onSelect: () => openSearch(),
            },
            openChatMode && {
              id: "chrome-chat",
              icon: "chat",
              label: tr("切换传统对话模式", "Switch to chat mode"),
              shortcut: "Shift+T",
              onSelect: () => openChatMode(),
            },
            openSettings && {
              id: "chrome-settings",
              icon: "settings",
              label: tr("设置", "Settings"),
              onSelect: () => openSettings(),
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  if (contextMenu.kind === "tab") {
    const tab = (canvases || []).find((c) => c.id === contextMenu.canvasId);
    if (!tab) return null;
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel={tab.name || tr("未命名画布", "Untitled canvas")}
        header={{
          badgeTone: "group",
          title: tab.name || tr("未命名画布", "Untitled canvas"),
          pill: tr("画布", "Canvas"),
        }}
        sections={[
          [
            {
              id: "tab-rename",
              icon: "edit",
              label: tr("重命名画布", "Rename canvas"),
              onSelect: () => {
                void switchCanvas?.(tab.id);
                window.setTimeout(() => setEditingCanvasId?.(tab.id), 40);
              },
            },
            copyCanvasNameLink && {
              id: "tab-copy-link",
              icon: "link",
              label: tr("复制画布链接", "Copy canvas link"),
              onSelect: () => copyCanvasNameLink(tab.name),
            },
            duplicateBrowserCanvas && {
              id: "tab-duplicate",
              icon: "copy",
              label: tr("创建画布副本", "Duplicate canvas"),
              onSelect: () => { void duplicateBrowserCanvas(tab.id); },
            },
            openChatMode && {
              id: "tab-chat-mode",
              icon: "chat",
              label: tr("在对话模式打开", "Open in chat mode"),
              onSelect: () => {
                void Promise.resolve(switchCanvas?.(tab.id)).then(() => openChatMode());
              },
            },
          ],
          [
            closeCanvas && {
              id: "tab-close",
              icon: "trash",
              label: tr("关闭标签", "Close tab"),
              danger: true,
              onSelect: () => { void closeCanvas(tab.id); },
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  if (contextMenu.kind === "canvas") {
    const label = say || tr;
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel={tr("画布", "Canvas")}
        sections={[
          [
            {
              id: "canvas-new-node",
              icon: "plus",
              label: label("新建卡片", "New card"),
              onSelect: () => startNewAtPoint?.(contextMenu.point),
            },
            {
              id: "canvas-new-group",
              icon: "group",
              label: tr("新建分组框", "New group frame"),
              shortcut: "Ctrl+G",
              onSelect: () => createGroupFrame({ point: contextMenu.point }),
            },
            {
              id: "canvas-marquee",
              icon: "marquee",
              label: label("框选卡片", "Box select"),
              onSelect: () => enterMobileSelectMode?.(),
            },
          ],
          [
            fitView && {
              id: "canvas-fit",
              icon: "fit",
              label: tr("全览画布", "Fit canvas"),
              shortcut: "F",
              onSelect: () => fitView(),
            },
            autoLayout && {
              id: "canvas-arrange",
              icon: "subtree",
              label: tr("自动整理布局", "Auto-arrange"),
              onSelect: () => autoLayout(),
            },
            openChatMode && {
              id: "canvas-chat-mode",
              icon: "chat",
              label: tr("切换传统对话模式", "Switch to traditional chat mode"),
              shortcut: "⇧T",
              onSelect: () => openChatMode(),
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  if (contextMenu.kind === "quick") {
    const quickTargetNodes = resolveMenuTargetNodes(null, contextMenu.ids, nodes);
    const quickTargetIds = quickTargetNodes.map((node) => node.id);
    const quickGroupedIds = quickTargetNodes
      .filter((node) => !isGroupNode(node) && enclosingGroupsFor(node.id, nodes, nodeSizes).length > 0)
      .map((node) => node.id);
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        className="quick-thought-context"
        ariaLabel={quickCopy.mode}
        header={{
          badgeTone: "quick",
          title: quickCopy.mode,
          pill: quickTargetIds.length ? tr(`已选 ${quickTargetIds.length} 项`, `${quickTargetIds.length} selected`) : undefined,
          subtitle: quickCopy.deleteHint,
        }}
        swatches={quickTargetNodes.length > 0 ? {
          colors: NODE_COLORS,
          activeValue: sharedNodeColor(quickTargetNodes),
          labelFor: colorLabel,
          accentFor: groupAccentColor,
          ariaLabel: tr("卡片颜色", "Card color"),
          onPick: (color) => setNodes((items) => recolorNodes(items, quickTargetIds, color)),
        } : undefined}
        sections={[
          [
            {
              id: "quick-create",
              icon: "plus",
              label: quickCopy.create,
              shortcut: tr("双击", "2×Click"),
              onSelect: () => createQuickIdea(contextMenu.point),
            },
            {
              id: "quick-group",
              icon: "group",
              label: quickTargetIds.length ? tr("框选为分组框", "Group into frame") : tr("新建分组框", "New group frame"),
              shortcut: "Ctrl+G",
              onSelect: () => createGroupFrame({ explicitIds: quickTargetIds.length ? new Set(quickTargetIds) : null, point: contextMenu.point }),
            },
            quickGroupedIds.length > 0 && {
              id: "quick-detach",
              icon: "detach",
              label: tr("移出分组框", "Remove from group frame"),
              shortcut: "Ctrl+⇧+G",
              onSelect: () => detachFromGroup(quickGroupedIds),
            },
          ],
          [
            {
              id: "quick-delete",
              icon: "trash",
              label: quickCopy.delete,
              shortcut: "Del",
              danger: true,
              disabled: !quickTargetIds.length,
              onSelect: () => deleteSelection(new Set(quickTargetIds)),
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  if (contextMenu.kind === "relation") {
    const srcTitle = graph.byId.get(contextMenu.sourceId)?.title || "";
    const tgtTitle = graph.byId.get(contextMenu.targetId)?.title || "";
    const liveSource = nodes.find((node) => node.id === contextMenu.sourceId);
    const liveType = liveSource?.relations?.find((item) => item.targetId === contextMenu.targetId)?.type || contextMenu.type || "reference";
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel={tr("关系连线", "Relation link")}
        header={{
          badgeTone: "link",
          title: tr("关系连线", "Relation link"),
          pill: liveType === "merge" ? tr("合并", "Merge") : tr("引用", "Reference"),
          subtitle: srcTitle && tgtTitle ? `${srcTitle} → ${tgtTitle}` : undefined,
        }}
        sections={[
          [
            {
              id: "rel-reference",
              role: "menuitemradio",
              groupLabel: tr("关联方式", "Link type"),
              label: tr("设为引用关系", "Set as reference link"),
              checked: liveType !== "merge",
              onSelect: () => commitRelation(contextMenu.sourceId, contextMenu.targetId, "reference"),
            },
            {
              id: "rel-merge",
              role: "menuitemradio",
              groupLabel: tr("关联方式", "Link type"),
              label: tr("设为合并关系", "Set as merge link"),
              checked: liveType === "merge",
              onSelect: () => commitRelation(contextMenu.sourceId, contextMenu.targetId, "merge"),
            },
          ],
          [
            {
              id: "rel-delete",
              icon: "trash",
              label: tr("删除连线", "Delete link"),
              shortcut: "Del",
              danger: true,
              onSelect: () => {
                const relation = { sourceId: contextMenu.sourceId, targetId: contextMenu.targetId };
                setRemovingRelation(relation);
                window.setTimeout(() => {
                  setNodes((items) => items.map((node) => node.id === relation.sourceId ? { ...node, relations: (node.relations || []).filter((item) => item.targetId !== relation.targetId) } : node));
                  setRemovingRelation(null);
                }, 210);
              },
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  if (contextMenu.kind === "parent") {
    const parentTitle = graph.byId.get(contextMenu.parentId)?.title || "";
    const childTitle = graph.byId.get(contextMenu.childId)?.title || "";
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel={tr("分支连线", "Branch link")}
        header={{
          badgeTone: "link",
          title: tr("分支连线", "Branch link"),
          subtitle: parentTitle && childTitle ? `${parentTitle} → ${childTitle}` : undefined,
        }}
        sections={[
          [
            {
              id: "parent-detach",
              icon: "unlink",
              label: tr("解除父子关系", "Detach parent and child"),
              danger: true,
              onSelect: () => setNodes((items) => items.map((node) => node.id === contextMenu.childId ? detachParent(node, contextMenu.parentId) : node)),
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  const menuNode = nodes.find((node) => node.id === contextMenu.nodeId);
  if (!menuNode) return null;

  const targetNodes = resolveMenuTargetNodes(menuNode.id, contextMenu.ids, nodes);
  const targetIds = targetNodes.map((node) => node.id);

  if (targetNodes.length > 1) {
    const nonGroupTargets = targetNodes.filter((node) => !isGroupNode(node));
    const groupedCardIds = nonGroupTargets
      .filter((node) => enclosingGroupsFor(node.id, nodes, nodeSizes).length > 0)
      .map((node) => node.id);
    const allFavorited = nonGroupTargets.length > 0 && nonGroupTargets.every((node) => node.favorite);
    const nonGroupSet = new Set(nonGroupTargets.map((node) => node.id));
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel={tr(`已选 ${targetNodes.length} 项`, `${targetNodes.length} selected`)}
        header={{
          badgeTone: nonGroupTargets.length === 0 ? "group" : (menuNode.type || "thought"),
          title: tr(`已选 ${targetNodes.length} 项`, `${targetNodes.length} selected`),
          pill: nonGroupTargets.length === targetNodes.length ? tr(`${targetNodes.length} 张卡片`, `${targetNodes.length} cards`) : undefined,
        }}
        swatches={{
          colors: NODE_COLORS,
          activeValue: sharedNodeColor(targetNodes),
          labelFor: colorLabel,
          accentFor: groupAccentColor,
          ariaLabel: tr("卡片颜色", "Card color"),
          onPick: (color) => setNodes((items) => recolorNodes(items, targetIds, color)),
        }}
        sections={[
          [
            nonGroupTargets.length > 0 && {
              id: "batch-group",
              icon: "group",
              label: tr("放入分组框", "Wrap in group frame"),
              shortcut: "Ctrl+G",
              onSelect: () => createGroupFrame({ explicitIds: new Set(targetIds) }),
            },
            groupedCardIds.length > 0 && {
              id: "batch-detach-group",
              icon: "detach",
              label: tr("移出分组框", "Remove from group frame"),
              shortcut: "Ctrl+⇧+G",
              onSelect: () => detachFromGroup(groupedCardIds),
            },
            nonGroupTargets.length > 1 && {
              id: "batch-merge",
              icon: "branch",
              label: tr("合并工作台", "Merge workspace"),
              onSelect: () => setMergeWorkbench(true),
            },
          ],
          [
            nonGroupTargets.length > 0 && {
              id: "batch-favorite",
              icon: allFavorited ? "starFilled" : "star",
              label: allFavorited ? tr("取消收藏", "Remove favorite") : tr("收藏", "Favorite"),
              accent: allFavorited,
              onSelect: () => setNodes((items) => items.map((node) => (nonGroupSet.has(node.id) ? { ...node, favorite: !allFavorited } : node))),
            },
            {
              id: "batch-copy",
              icon: "copy",
              label: tr("复制卡片", "Copy card"),
              shortcut: "Ctrl+C",
              onSelect: () => { void copySelectedNodes(new Set(targetIds)); },
            },
          ],
          [
            {
              id: "batch-delete",
              icon: "trash",
              label: tr(`删除选中的 ${targetIds.length} 个节点`, `Delete ${targetIds.length} selected nodes`),
              shortcut: "Del",
              danger: true,
              onSelect: () => deleteSelection(new Set(targetIds)),
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  if (isGroupNode(menuNode)) {
    const count = containedCardCount(menuNode, nodes, nodeSizes);
    const borderBadge = menuNode.borderStyle === "dashed"
      ? tr("虚线", "Dashed")
      : menuNode.borderStyle === "none"
        ? tr("无边框", "None")
        : tr("实线", "Solid");
    return (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        openKey={openKey}
        ariaLabel={menuNode.title || tr("未命名分组", "Untitled group")}
        header={{
          badgeTone: "group",
          title: menuNode.title || tr("未命名分组", "Untitled group"),
          pill: count > 0 ? tr(`${count} 张卡片`, `${count} cards`) : tr("空分组", "Empty group"),
        }}
        swatches={{
          colors: NODE_COLORS,
          activeValue: menuNode.color || "",
          labelFor: colorLabel,
          accentFor: groupAccentColor,
          ariaLabel: tr("分组框颜色", "Group frame color"),
          onPick: (color) => recolorGroup(menuNode.id, color),
        }}
        sections={[
          [
            {
              id: "group-collapse",
              icon: menuNode.collapsed ? "expand" : "collapse",
              label: menuNode.collapsed ? tr("展开分组", "Expand group") : tr("折叠分组", "Collapse group"),
              onSelect: () => toggleGroupCollapse(menuNode.id),
            },
            {
              id: "group-lock",
              icon: menuNode.locked ? "unlock" : "lock",
              label: menuNode.locked ? tr("解锁分组", "Unlock group") : tr("锁定分组", "Lock group"),
              onSelect: () => toggleGroupLock(menuNode.id),
            },
            {
              id: "group-autofit",
              role: "menuitemcheckbox",
              label: tr("自动贴合内部卡片", "Auto-fit to cards"),
              checked: Boolean(menuNode.autoFit),
              onSelect: () => toggleGroupAutoFit(menuNode.id),
            },
            {
              id: "group-border",
              icon: "border",
              label: tr("切换边框样式", "Cycle border style"),
              badge: borderBadge,
              keepOpen: true,
              onSelect: () => cycleGroupBorderStyle(menuNode.id),
            },
          ],
          [
            {
              id: "group-rename",
              icon: "edit",
              label: tr("重命名分组", "Rename group"),
              shortcut: "F2",
              onSelect: () => { selectNode(menuNode.id); setInspectorOpen(false); setEditingGroupId(menuNode.id); },
            },
            {
              id: "group-fit",
              icon: "fit",
              label: tr("适配内部卡片", "Fit to contained cards"),
              disabled: !count || Boolean(menuNode.collapsed),
              onSelect: () => fitGroupToCards(menuNode.id),
            },
            {
              id: "group-select-inside",
              icon: "selectInside",
              label: tr("选中内部卡片", "Select contained cards"),
              disabled: !count || Boolean(menuNode.collapsed),
              onSelect: () => selectGroupContents(menuNode.id),
            },
            {
              id: "group-inspector",
              icon: "inspector",
              label: tr("打开分组详情", "Open group details"),
              shortcut: "I",
              onSelect: () => { selectNode(menuNode.id); openInspector(); },
            },
          ],
          [
            {
              id: "group-unpack",
              icon: "unpack",
              label: tr("拆包为想法卡片", "Unpack to idea card"),
              onSelect: () => unpackGroupToCard(menuNode.id),
            },
            {
              id: "group-ungroup",
              icon: "ungroup",
              label: tr("解散分组框（保留卡片）", "Ungroup (keep cards)"),
              shortcut: "Ctrl+⇧+G",
              onSelect: () => deleteSelection(new Set([menuNode.id])),
            },
            count > 0 && {
              id: "group-delete-all",
              icon: "trash",
              label: tr("删除分组及内部卡片", "Delete group and cards"),
              danger: true,
              onSelect: () => deleteGroupWithCards(menuNode.id),
            },
          ],
        ]}
        onClose={closeMenu}
      />
    );
  }

  const hasSubtree = (graph.descendantCount.get(menuNode.id) || 0) > 0;
  const inGroup = enclosingGroupsFor(menuNode.id, nodes, nodeSizes).length > 0;
  const typePill = menuNode.type === "conversation" ? copy.chat : menuNode.type === "action" ? copy.action : copy.idea;
  return (
    <ContextMenu
      x={contextMenu.x}
      y={contextMenu.y}
      openKey={openKey}
      ariaLabel={menuNode.title || tr("未命名节点", "Untitled node")}
      header={{
        badgeTone: menuNode.type || "thought",
        title: menuNode.title || tr("未命名节点", "Untitled node"),
        pill: typePill,
      }}
      swatches={{
        colors: NODE_COLORS,
        activeValue: menuNode.color || "",
        labelFor: colorLabel,
        accentFor: groupAccentColor,
        ariaLabel: tr("卡片颜色", "Card color"),
        onPick: (color) => setNodes((items) => items.map((node) => (node.id === menuNode.id ? { ...node, color } : node))),
      }}
      sections={[
        [
          {
            id: "node-branch",
            icon: "branch",
            label: tr("从这里创建分支", "Create branch from here"),
            onSelect: () => startBranch(menuNode),
          },
          {
            id: "node-edit",
            icon: "edit",
            label: tr("编辑节点", "Edit node"),
            disabled: !canEditCard(menuNode),
            onSelect: () => startEditingNode(menuNode),
          },
          {
            id: "node-inspector",
            icon: "inspector",
            label: tr("打开卡片详情", "Open card details"),
            shortcut: "I",
            onSelect: () => { selectNode(menuNode.id); openInspector(); },
          },
          {
            id: "node-thread",
            icon: "thread",
            label: tr("在线程中阅读", "Read as thread"),
            shortcut: "T",
            onSelect: () => { selectNode(menuNode.id); openThread(menuNode); },
          },
        ],
        [
          {
            id: "node-group",
            icon: "group",
            label: tr("放入分组框", "Wrap in group frame"),
            shortcut: "Ctrl+G",
            onSelect: () => createGroupFrame({ explicitIds: selectedIds.has(menuNode.id) ? new Set(selectedIds) : new Set([menuNode.id]) }),
          },
          hasSubtree && {
            id: "node-pack-subtree",
            icon: "subtree",
            label: tr("将子树转为分组框", "Wrap subtree in group frame"),
            onSelect: () => packSubtreeAsGroup(menuNode.id),
          },
          inGroup && {
            id: "node-detach-group",
            icon: "detach",
            label: tr("移出分组框", "Remove from group frame"),
            shortcut: "Ctrl+⇧+G",
            onSelect: () => detachFromGroup(menuNode.id),
          },
          (hasSubtree || collapsedIds.has(menuNode.id)) && {
            id: "node-collapse",
            icon: collapsedIds.has(menuNode.id) ? "expand" : "collapse",
            label: collapsedIds.has(menuNode.id) ? tr("展开子节点", "Expand children") : tr("折叠子节点", "Collapse children"),
            onSelect: () => toggleCollapse(menuNode.id),
          },
          {
            id: "node-favorite",
            icon: menuNode.favorite ? "starFilled" : "star",
            label: menuNode.favorite ? tr("取消收藏", "Remove favorite") : tr("收藏", "Favorite"),
            accent: Boolean(menuNode.favorite),
            onSelect: () => setNodes((items) => items.map((node) => (node.id === menuNode.id ? { ...node, favorite: !node.favorite } : node))),
          },
          {
            id: "node-copy",
            icon: "copy",
            label: tr("复制卡片", "Copy card"),
            shortcut: "Ctrl+C",
            onSelect: () => {
              if (!selectedIds.has(menuNode.id)) {
                setSelectedIds(new Set([menuNode.id]));
                setSelectedId(menuNode.id);
              }
              void copySelectedNodes(new Set([menuNode.id]));
            },
          },
          copyCanvasLink && {
            id: "node-copy-link",
            icon: "link",
            label: tr("复制画布链接", "Copy canvas link"),
            onSelect: () => copyCanvasLink(menuNode),
          },
        ],
        [
          {
            id: "node-delete",
            icon: "trash",
            label: tr("删除节点", "Delete node"),
            shortcut: "Del",
            danger: true,
            onSelect: () => {
              setSelectedIds(new Set([menuNode.id]));
              setSelectedId(menuNode.id);
              deleteSelection(new Set([menuNode.id]));
            },
          },
        ],
      ]}
      onClose={closeMenu}
    />
  );
}
