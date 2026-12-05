import {remapNodes} from './document.mjs';
export const LIBRARY_KEY='wendaflow-canvas-library-v1';
export function mergeCanvases(open,closed=[]) {
 const seen=new Set();return [...open,...closed].filter(c=>c&&typeof c.id==='string'&&!seen.has(c.id)&&seen.add(c.id));
}
export const FOLDER_COLORS=['default','blue','amber','coral','purple','slate'];
export function folderParentId(folder){return typeof folder?.parentId==='string'?folder.parentId:'';}
function sanitizeGroups(raw){
 if(!Array.isArray(raw))return [];
 const valid=raw.filter(g=>g&&typeof g.id==='string'&&g.id&&typeof g.name==='string');
 const byId=new Map(valid.map(g=>[g.id,g]));
 return valid.map(g=>{
  const next={id:g.id,name:g.name};
  if(typeof g.color==='string'&&g.color)next.color=g.color;
  if(typeof g.parentId==='string'&&g.parentId&&g.parentId!==g.id&&byId.has(g.parentId)){
   // Guard against cycles in stored parentId chains.
   const seen=new Set([g.id]);
   let cursor=g.parentId,cycle=false;
   while(cursor){if(seen.has(cursor)){cycle=true;break;}seen.add(cursor);cursor=byId.get(cursor)?.parentId||'';}
   if(!cycle)next.parentId=g.parentId;
  }
  return next;
 });
}
export function loadLibrary(storage,canvases) {
 let data;try{data=JSON.parse(storage.getItem(LIBRARY_KEY)||'null');}catch{}
 const ids=new Set(canvases.map(c=>c.id));
 return {version:1,cards:data?.cards&&typeof data.cards==='object'?data.cards:{},groups:sanitizeGroups(data?.groups),openTabs:Array.isArray(data?.openTabs)?[...new Set(data.openTabs)].filter(id=>ids.has(id)):canvases.filter(c=>!c.closedAt).map(c=>c.id),sidebar:data?.sidebar!==false};
}
export function writeLibrary(storage,data){storage.setItem(LIBRARY_KEY,JSON.stringify(data));return data;}
export function openLibraryTab(meta,id,now=new Date().toISOString()) {
 return {...meta,openTabs:meta.openTabs.includes(id)?meta.openTabs:[...meta.openTabs,id],cards:{...meta.cards,[id]:{...meta.cards[id],lastOpenedAt:now}}};
}
export function visibleLibraryTabs(items,activeId,limit=4) {
 if(items.length<=limit)return items;
 const result=items.slice(-limit);if(!result.some(c=>c.id===activeId)){const active=items.find(c=>c.id===activeId);if(active)result[0]=active;}return result;
}
export function libraryItems(canvases,meta) {
 return canvases.map(c=>({...c,...meta.cards[c.id],isOpen:meta.openTabs.includes(c.id)}));
}
export function folderChildren(groups=[],parentId='') {
 const target=parentId||'';
 return groups.filter(g=>g&&folderParentId(g)===target);
}
export function folderBreadcrumb(groups=[],folderId='') {
 if(!folderId)return [];
 const byId=new Map(groups.map(g=>[g.id,g]));
 const trail=[],seen=new Set();
 let cursor=folderId;
 while(cursor&&!seen.has(cursor)){
  const folder=byId.get(cursor);
  if(!folder)break;
  seen.add(cursor);
  trail.unshift(folder);
  cursor=folderParentId(folder);
 }
 return trail;
}
export function folderDescendantIds(groups=[],folderId='') {
 const ids=new Set();
 if(!folderId)return ids;
 ids.add(folderId);
 let added=true;
 while(added){
  added=false;
  for(const g of groups){
   if(g?.id&&!ids.has(g.id)&&ids.has(folderParentId(g))){ids.add(g.id);added=true;}
  }
 }
 return ids;
}
export function countFolderItems(items=[],groups=[],folderId='') {
 const ids=folderDescendantIds(groups,folderId);
 if(!ids.size)return 0;
 return items.filter(c=>c&&!c.trashedAt&&ids.has(c.groupId)).length;
}
export function folderPathLabel(groups=[],folderId='',separator=' / ') {
 return folderBreadcrumb(groups,folderId).map(g=>g.name).join(separator);
}
export function canMoveFolder(groups=[],folderId,targetParentId='') {
 if(!folderId)return false;
 if(!groups.some(g=>g.id===folderId))return false;
 const target=targetParentId||'';
 if(!target)return true;
 if(!groups.some(g=>g.id===target))return false;
 return !folderDescendantIds(groups,folderId).has(target);
}
export function flattenFolders(groups=[],{excludeId=''}={}) {
 const excluded=excludeId?folderDescendantIds(groups,excludeId):new Set();
 const result=[];
 const visit=(parentId,depth,prefix)=>{
  for(const folder of folderChildren(groups,parentId)){
   if(excluded.has(folder.id))continue;
   const path=prefix?`${prefix} / ${folder.name}`:folder.name;
   result.push({folder,depth,path});
   visit(folder.id,depth+1,path);
  }
 };
 visit('',0,'');
 return result;
}
export function moveFolderInMeta(meta,folderId,targetParentId='') {
 const groups=meta?.groups||[];
 if(!canMoveFolder(groups,folderId,targetParentId))return meta;
 const target=targetParentId||'';
 return {
  ...meta,
  groups:groups.map(g=>{
   if(g.id!==folderId)return g;
   const {parentId:_old,...rest}=g;
   return target?{...rest,parentId:target}:rest;
  }),
 };
}
export function deleteFolderFromMeta(meta,folderId) {
 const groups=meta?.groups||[];
 const target=groups.find(g=>g.id===folderId);
 if(!target)return meta;
 const fallbackParent=folderParentId(target);
 const nextGroups=groups.filter(g=>g.id!==folderId).map(g=>{
  if(folderParentId(g)!==folderId)return g;
  const {parentId:_old,...rest}=g;
  return fallbackParent?{...rest,parentId:fallbackParent}:rest;
 });
 const nextCards=Object.fromEntries(
  Object.entries(meta.cards||{}).map(([key,card])=>[key,card?.groupId===folderId?{...card,groupId:fallbackParent}:card]),
 );
 return {...meta,groups:nextGroups,cards:nextCards};
}
export function queryLibrary(items,{query='',filter='recent',sort='recent',groups=[],includeSubfolders=false,rootOnly=false}={}) {
 const needle=query.trim().toLocaleLowerCase();
 const groupSet=filter.startsWith('group:')
  ?(includeSubfolders?folderDescendantIds(groups,filter.slice(6)):new Set([filter.slice(6)]))
  :null;
 const knownGroupIds=rootOnly?new Set(groups.map(g=>g.id)):null;
 return items
  .filter(c=>filter==='trash'?!!c.trashedAt:!c.trashedAt)
  .filter(c=>{
   if(filter==='starred')return !!c.starred;
   if(groupSet)return groupSet.has(c.groupId);
   if(rootOnly&&!needle&&knownGroupIds?.size)return !c.groupId||!knownGroupIds.has(c.groupId);
   return true;
  })
  .filter(c=>!needle||c.name.toLocaleLowerCase().includes(needle))
  .sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):String(b.lastOpenedAt||b.updatedAt||'').localeCompare(String(a.lastOpenedAt||a.updatedAt||'')));
}
export function computeDragAutoScrollDelta(pointerY,rect) {
 if(!Number.isFinite(pointerY)||!rect||!(rect.height>0))return 0;
 const edge=Math.min(72,Math.max(44,rect.height*0.22));
 if(pointerY<rect.top+edge){
  const intensity=Math.min(1.6,(rect.top+edge-pointerY)/edge);
  return -Math.max(4,Math.round(intensity*14));
 }
 if(pointerY>rect.bottom-edge){
  const intensity=Math.min(1.6,(pointerY-(rect.bottom-edge))/edge);
  return Math.max(4,Math.round(intensity*14));
 }
 return 0;
}
export function summarizeCanvas(state) {
 const nodes=state?.nodes||[];return {count:nodes.length,nodes:nodes.slice(0,70).map(({id,x,y,parentId,type,title})=>({id,x,y,parentId,type,label:String(title||'').slice(0,12)})),unavailable:!state};
}
export function reorderLibraryTabs(meta,source,target){
 if(source===target||!meta.openTabs.includes(source)||!meta.openTabs.includes(target))return meta;
 const openTabs=meta.openTabs.filter(id=>id!==source);openTabs.splice(openTabs.indexOf(target),0,source);return {...meta,openTabs};
}

export function duplicateCanvasState(state,idFactory){
 const copy=JSON.parse(JSON.stringify(state));
 const map=new Map(copy.nodes.map(n=>[n.id,idFactory()]));
 return {...copy,nodes:remapNodes(copy.nodes,map).map(n=>['queued','thinking','streaming','running'].includes(n.status)?{...n,status:'stopped',generationPhase:null}:n),selectedId:map.get(copy.selectedId)||null,collapsedIds:(copy.collapsedIds||[]).map(id=>map.get(id)).filter(Boolean)};
}

// Explicit lifetime markers protect imported/copied/legacy canvases. The legacy
// fallback recognizes only the exact empty placeholder written by old New Canvas.
export function isTemporaryCanvas(canvas,policy={},stored) {
 if(!canvas||policy[canvas.id]===true||canvas.temporary===false||canvas.savedAt||canvas.closedAt)return false;
 if(canvas.temporary===true)return true;
 if(!/^(新画布|New canvas)\s+\d+$/.test(canvas.name||'')||!stored)return false;
 const keys=Object.keys(stored);
 return keys.every(key=>['nodes','selectedId','collapsedIds','viewport'].includes(key))&&Array.isArray(stored.nodes)&&stored.nodes.length===0&&stored.selectedId==null&&Array.isArray(stored.collapsedIds)&&stored.collapsedIds.length===0&&stored.viewport?.x===20&&stored.viewport?.y===20&&stored.viewport?.zoom===.9;
}
export function durableCanvasIndex(canvases,activeId,policy={},discarded=new Set()) {
 const saved=canvases.filter(canvas=>!discarded.has(canvas.id)&&!isTemporaryCanvas(canvas,policy));
 return {canvases:saved,activeId:saved.some(canvas=>canvas.id===activeId)?activeId:saved.at(-1)?.id||null};
}
