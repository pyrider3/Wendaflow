import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {parse} from '@babel/parser';
import {createGraphIndex,updateGraphIndex} from './graph-index.mjs';import {ConnectionGeometry,connectionPath,viewportTransform,needsViewportSnapshot} from './camera.mjs';
const nodes=[{id:'a',x:0,y:0},{id:'b',x:200,y:0,parentId:'a'},{id:'c',x:400,y:0,parentId:'b'},{id:'d',x:200,y:100,parentId:'a'},{id:'root',x:0,y:200}];
test('graph index matches children, ancestors, descendants and collapsed visibility',()=>{const g=createGraphIndex(nodes);assert.equal(g.children.get('a').length,2);assert.equal(g.descendantCount.get('a'),3);assert.equal(g.descendantCount.get('b'),1);assert.equal(g.isDescendant('c','a'),true);assert.equal(g.isDescendant('a','c'),false);assert.deepEqual(g.ancestors('c').map(n=>n.id),['a','b','c']);assert.deepEqual([...g.ancestorIds(['c','d'])].sort(),['a','b','c','d']);assert.deepEqual(g.visibleNodes(new Set(['b'])).map(n=>n.id),['a','b','d','root']);assert.strictEqual(g.visibleNodes(new Set()),nodes);});
test('deep 20000-node chains have bounded iterative index construction and queries',()=>{const input=Array.from({length:20000},(_,i)=>({id:String(i),parentId:i?String(i-1):null}));const g=createGraphIndex(input);assert.equal(g.descendantCount.get('0'),19999);assert.equal(g.isDescendant('19999','0'),true);assert.equal(g.visibleNodes(new Set(['10000'])).length,10001);});
test('malformed cached cycles cannot hang the index',()=>{const g=createGraphIndex([{id:'a',parentId:'b'},{id:'b',parentId:'a'},{id:'orphan',parentId:'missing'}]);assert.equal(g.byId.size,3);assert.equal(g.ancestors('a').length,2);assert.equal(g.visibleNodes(new Set()).length,3);});
test('camera snapshots are not published for ordinary pan/zoom frames inside overscan',()=>{const size={width:1280,height:720},start={x:20,y:20,zoom:.82};assert.equal(needsViewportSnapshot(start,{x:-190,y:-15,zoom:.82},size),false);assert.equal(needsViewportSnapshot(start,{x:-800,y:20,zoom:.82},size),true);assert.equal(needsViewportSnapshot(start,{x:20,y:20,zoom:.5},size,true),true);assert.equal(needsViewportSnapshot(start,{x:10,y:20,zoom:.8},size,true),false);});
function fixture(){const graph=new Map(nodes.map(n=>[n.id,n])),sizes=new Map(nodes.map(n=>[n.id,{width:100,height:40}]));let callback,requests=0;const path=(source,target,kind='parent')=>({dataset:{connectionKind:kind,...(kind==='parent'?{parentId:source,childId:target}:{sourceId:source,targetId:target})},value:'',writes:0,getAttribute(){return this.value;},setAttribute(key,value){this.value=value;this.writes++;}});const paths=[path('a','b'),path('b','c'),path('d','root','relation')];const manager=new ConnectionGeometry({getNode:id=>graph.get(id),getSize:id=>sizes.get(id),requestFrame:f=>{requests++;callback=f;return requests;},cancelFrame:()=>{callback=null;}});manager.bind({querySelectorAll:()=>paths});return {manager,paths,sizes,flush:()=>callback?.()};}
test('geometry uses cached sizes and touches only edges connected to changed nodes',()=>{const {manager,paths,sizes,flush}=fixture();assert.deepEqual(paths.map(p=>p.writes),[1,1,1]);sizes.set('a',{width:130,height:40});manager.invalidate(['a']);manager.invalidate(['a']);flush();assert.deepEqual(paths.map(p=>p.writes),[2,1,1]);assert.equal(paths[0].value,connectionPath('parent',nodes[0],nodes[1],sizes.get('a'),sizes.get('b')));});
test('camera transform alone needs no edge recalculation; unchanged paths are not written',()=>{const {manager,paths}=fixture();assert.equal(viewportTransform({x:12,y:-9,zoom:.4}),'translate3d(12px, -9px, 0) scale(0.4)');manager.invalidate();manager.flush();assert.deepEqual(paths.map(p=>p.writes),[1,1,1]);});
test('canceling geometry work does not write stale paths after a canvas switch',()=>{const {manager,paths,sizes,flush}=fixture();sizes.set('a',{width:200,height:40});manager.invalidate(['a']);manager.cancel();flush();assert.equal(paths[0].writes,1);});
const source=fs.readFileSync(new URL('../main.jsx',import.meta.url),'utf8');const app=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='App');
test('actual camera commits transform immediately without full React renders per input',()=>{let renders=0,phase=0;const world={style:{setProperty(){}}},svg={style:{}},start={x:20,y:20,zoom:.82};const context={startTransition:fn=>fn(),viewportTransform,needsViewportSnapshot,previewEnabled:false,viewportRef:{current:start},viewportSnapshotRef:{current:start},viewportSizeRef:{current:{width:1280,height:720}},semanticPreviewRef:{current:0},worldRef:{current:world},connectionsRef:{current:svg},setPreviewLayoutActive(){phase++;},setPreviewContentPhase(){},setPreviewFullSizes(){},setViewport(){renders++;}};const f=app.body.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='commitViewport');vm.createContext(context);vm.runInContext(source.slice(f.start,f.end),context);for(let i=1;i<=36;i++)context.commitViewport({x:20-i*6,y:20-i,zoom:.82},false);assert.equal(renders,0);assert.equal(phase,0);assert.equal(world.style.transform,svg.style.transform);assert.equal(context.viewportRef.current.x,-196);context.commitViewport(context.viewportRef.current,true);assert.equal(renders,1);});

test('high-frequency pan input paints only the latest position once per display frame',async()=>{
  const {LatestFrame}=await import('./camera.mjs');let callback,calls=0;const painted=[];
  const frames=new LatestFrame(value=>painted.push(value),fn=>{callback=fn;calls++;return calls;},()=>{callback=null;});
  for(let i=0;i<200;i++)frames.enqueue({x:i,y:-i});
  assert.equal(calls,1);assert.equal(painted.length,0);callback();assert.deepEqual(painted,[{x:199,y:-199}]);
  frames.enqueue({x:220,y:10});frames.flush();assert.deepEqual(painted.at(-1),{x:220,y:10});assert.equal(callback,null);
  frames.enqueue({x:999,y:999});frames.clear();assert.equal(callback,null);frames.flush();assert.equal(painted.length,2);
});
test('pan release uses release coordinates and flushes the last frame before publishing',()=>{
  const handler=app.body.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='endPointer');
  const noop=()=>{};let result,cleared=false;const view={x:20,y:30,zoom:.8};
  const context={endHistory:noop,relationDragRef:{current:null},quickBlankClick:{current:null},panInputRef:{current:{startX:100,startY:100,x:20,y:30,moved:false}},panFramesRef:{current:{enqueue(v){result=v;},flush(){context.viewportRef.current=result;}}},cameraGestureRef:{current:true},targetViewportRef:{current:view},viewportRef:{current:view},commitViewport(v,force){assert.equal(force,true);assert.deepEqual({...v},{x:220,y:80,zoom:.8});},clearSelection(){cleared=true;},closeRootComposer:noop,marquee:null,resizingRef:{current:null},setDragging:noop,setPanning:noop,setMarquee:noop,setResizing:noop};
  vm.createContext(context);vm.runInContext(source.slice(handler.start,handler.end),context);context.endPointer({type:'pointerup',clientX:300,clientY:150});
  assert.equal(context.panInputRef.current,null);assert.equal(context.cameraGestureRef.current,false);assert.equal(cleared,false);
});

test('zoom easing has equal progress at 60Hz, 120Hz and a dropped frame',async()=>{
  const {advanceViewport}=await import('./camera.mjs');const start={x:0,y:0,zoom:1},target={x:100,y:-200,zoom:.3};
  const one=advanceViewport(start,target,1000/60);assert.ok(Math.abs(one.x-20)<1e-9);
  const twice=advanceViewport(advanceViewport(start,target,1000/120),target,1000/120);
  for(const key of ['x','y','zoom'])assert.ok(Math.abs(twice[key]-one[key])<1e-9);
  const dropped=advanceViewport(start,target,1000/30),two=advanceViewport(one,target,1000/60);
  for(const key of ['x','y','zoom'])assert.ok(Math.abs(dropped[key]-two[key])<1e-9);
  const gap=advanceViewport(start,target,10000);assert.ok(gap.zoom>target.zoom&&gap.zoom<start.zoom);
});
test('a wheel burst reads the canvas rect once and preserves the pointer anchor',()=>{
  const handler=app.body.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='zoomCanvas');let reads=0,frames=0;
  const context={quickBlankClick:{current:null},wheelRectRef:{current:null},canvasRef:{current:{getBoundingClientRect(){reads++;return{left:10,top:20};}}},targetViewportRef:{current:{x:20,y:30,zoom:1}},zoomFrameRef:{current:null},requestAnimationFrame(){frames++;return frames;},animateViewport(){}};
  vm.createContext(context);vm.runInContext(source.slice(handler.start,handler.end),context);
  const event={clientX:500,clientY:400,deltaY:10,preventDefault(){}};
  for(let i=0;i<40;i++)context.zoomCanvas(event);
  assert.equal(reads,1);assert.equal(frames,1);const end=context.targetViewportRef.current;
  assert.ok(Math.abs((490-end.x)/end.zoom-470)<1e-8);assert.ok(Math.abs((380-end.y)/end.zoom-350)<1e-8);
  context.wheelRectRef.current=null;context.zoomCanvas(event);assert.equal(reads,2);
});
test('camera paints immediately while scene updates may remain deferred',()=>{
  const handler=app.body.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='commitViewport');const pending=[];let rendered;
  const start={x:0,y:0,zoom:1};const context={viewportTransform,needsViewportSnapshot,startTransition:fn=>pending.push(fn),previewEnabled:false,viewportRef:{current:start},viewportSnapshotRef:{current:start},viewportSizeRef:{current:{width:1000,height:700}},semanticPreviewRef:{current:0},worldRef:{current:{style:{setProperty(){}}}},connectionsRef:{current:{style:{}}},setPreviewLayoutActive(){},setPreviewContentPhase(){},setPreviewFullSizes(){},setViewport(v){rendered=v;}};
  vm.createContext(context);vm.runInContext(source.slice(handler.start,handler.end),context);const next={x:-800,y:0,zoom:.8};context.commitViewport(next,false);
  assert.equal(rendered,undefined);assert.equal(pending.length,1);assert.equal(context.viewportRef.current,next);assert.equal(context.worldRef.current.style.transform,viewportTransform(next));assert.equal(context.viewportSnapshotRef.current,start);
  pending[0]();assert.equal(rendered,next);
});
test('updateGraphIndex reuses topology tables for position/content changes and rebuilds on structural edits',()=>{
  const base=[{id:'a',x:0,y:0,content:'A'},{id:'b',x:200,y:0,parentId:'a',content:'B'}];
  const g1=createGraphIndex(base);
  const moved=[base[0],{...base[1],x:260,y:40,content:'B2'}];
  const g2=updateGraphIndex(g1,moved);
  assert.strictEqual(g2.children,g1.children);
  assert.strictEqual(g2.descendantCount,g1.descendantCount);
  assert.equal(g2.byId.get('b').x,260);
  assert.equal(g2.ancestors('b')[1].content,'B2');
  const reparented=[base[0],{...base[1],parentId:null}];
  const g3=updateGraphIndex(g2,reparented);
  assert.notStrictEqual(g3.children,g2.children);
  assert.equal(g3.children.get('a').length,0);
});
test('high-frequency card drag and marquee reuse cached frame/rect state and flush before endHistory',()=>{
  const moveNode=app.body.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='movePointer');
  const endNode=app.body.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='endPointer');
  const order=[];let latestDrag=null,rectReads=0;
  const dragFrames={enqueue(v){latestDrag=v;},flush(){order.push('flush');},clear(){order.push('clear');}};
  const ctx={
    quickBlankClick:{current:null},relationDrag:null,relationDragRef:{current:null},resizing:null,marquee:null,
    dragging:{startX:100,startY:100,positions:new Map([['a',{x:10,y:20}]]),ids:['a'],started:true},
    viewportRef:{current:{zoom:2}},crossedDragThreshold:()=>true,dragFramesRef:{current:dragFrames},
    resizeFramesRef:{current:{flush(){},clear(){}}},relationFramesRef:{current:{clear(){}}},
    relationRectRef:{current:{left:0,top:0}},marqueeRectRef:{current:{left:10,top:20}},
    canvasRef:{current:{getBoundingClientRect(){rectReads++;return{left:10,top:20};}}},
    marqueeLiveRef:{current:null},marqueeFrameRef:{current:1},runMarqueeFrame(){},
    window:{requestAnimationFrame(){return 1;}},
    endHistory(){order.push('endHistory');},
    panInputRef:{current:null},resizingRef:{current:null},
    setDragging(){},setPanning(){},setMarquee(){},setResizing(){},setNodes(){throw new Error('should coalesce into dragFramesRef');},
  };
  vm.createContext(ctx);
  vm.runInContext(source.slice(moveNode.start,moveNode.end)+'\n'+source.slice(endNode.start,endNode.end),ctx);
  for(let i=1;i<=30;i++)ctx.movePointer({clientX:100+i*4,clientY:100+i*2});
  assert.equal(latestDrag.dx,60);assert.equal(latestDrag.dy,30);
  // Marquee uses cached marqueeRectRef without touching getBoundingClientRect.
  ctx.dragging=null;ctx.marquee={startX:0,startY:0,x:0,y:0};
  for(let i=1;i<=10;i++)ctx.movePointer({clientX:50+i,clientY:60+i});
  assert.equal(rectReads,0);assert.deepEqual({...ctx.marqueeLiveRef.current},{x:50,y:50});
  ctx.marquee=null;
  ctx.endPointer({type:'pointerup',clientX:220,clientY:160});
  assert.deepEqual(order,['flush','endHistory']);
  assert.equal(ctx.marqueeRectRef.current,null);
  assert.equal(ctx.relationRectRef.current,null);
});

test('parent lines attach to the facing sides so the arrowhead stays visible',()=>{
  const size={width:100,height:40};
  const ends=d=>{const n=d.match(/-?[\d.]+/g).map(Number);return {start:[n[0],n[1]],end:n.slice(-2)};};
  // Parent left of child: right edge → left edge (unchanged mind-map layout).
  assert.deepEqual(ends(connectionPath('parent',{x:0,y:0},{x:200,y:0},size,size)),{start:[100,20],end:[200,20]});
  // Parent right of child (extra parent placed to the right): left edge → right edge.
  assert.deepEqual(ends(connectionPath('parent',{x:300,y:-80},{x:0,y:0},size,size)),{start:[300,-60],end:[100,20]});
  // Stacked cards: bottom → top, or top → bottom when the child is above.
  assert.deepEqual(ends(connectionPath('parent',{x:0,y:0},{x:20,y:120},size,size)),{start:[50,40],end:[70,120]});
  assert.deepEqual(ends(connectionPath('parent',{x:0,y:120},{x:20,y:0},size,size)),{start:[50,120],end:[70,40]});
});

test('parent line endpoints move continuously as a card is dragged across the switch zone',()=>{
  const size={width:100,height:40},nums=d=>d.match(/-?[\d.]+(e-?\d+)?/g).map(Number);
  let prev=nums(connectionPath('parent',{x:0,y:0},{x:160,y:150},size,size));
  for(let x=159;x>=-160;x--){
    const next=nums(connectionPath('parent',{x:0,y:0},{x,y:150},size,size));
    assert.ok(next.every((v,i)=>Math.abs(v-prev[i])<8),`jump at x=${x}`);prev=next;
  }
});

test('parent line endpoint and incoming arrowhead never enter the interior of the target card in the diagonal switch zone',()=>{
  const parentSize={width:224,height:110},childSize={width:140,height:64};
  const nums=d=>d.match(/-?[\d.]+(e-?\d+)?/g).map(Number);
  const insideRoundedRect=(px,py,box,sz)=>{
    const r=Math.min(14,sz.width*.25,sz.height*.25);
    const eps=1e-3;
    if(px<=box.x+eps||px>=box.x+sz.width-eps||py<=box.y+eps||py>=box.y+sz.height-eps)return false;
    const cx=Math.min(Math.max(px,box.x+r),box.x+sz.width-r);
    const cy=Math.min(Math.max(py,box.y+r),box.y+sz.height-r);
    return Math.hypot(px-cx,py-cy)<r-eps;
  };
  // Sweep across the entire horizontal switch zone both below and above the parent.
  for(const y of [220,-180]){
    for(let x=-200;x<=280;x+=4){
      const target={x,y};
      const [x1,y1,c1x,c1y,c2x,c2y,x2,y2]=nums(connectionPath('parent',{x:0,y:0},target,parentSize,childSize));
      assert.equal(insideRoundedRect(x1,y1,{x:0,y:0},parentSize),false,`start buried inside parent at (${x},${y})`);
      assert.equal(insideRoundedRect(x2,y2,target,childSize),false,`end buried inside child at (${x},${y})`);
      // Point 8px back along the incoming tangent (where the arrowhead body sits) must stay strictly outside the child.
      const dx=c2x-x2,dy=c2y-y2,len=Math.hypot(dx,dy);
      assert.ok(len>=11,`incoming handle too short at (${x},${y}): ${len}`);
      const arrowBackX=x2+(dx/len)*8,arrowBackY=y2+(dy/len)*8;
      assert.equal(insideRoundedRect(arrowBackX,arrowBackY,target,childSize),false,`arrowhead body buried inside child at (${x},${y})`);
    }
  }
});

test('same-row relation curves arch cleanly above intermediate cards instead of slicing across them',()=>{
  const size={width:224,height:110},nums=d=>d.match(/-?[\d.]+/g).map(Number);
  const [x1,y1,c1x,c1y,c2x,c2y,x2,y2]=nums(connectionPath('relation',{x:1500,y:50},{x:600,y:50},size,size));
  // Leaves top of source, arches well above y=50, enters top of target.
  assert.equal(y1,50);
  assert.equal(y2,50);
  assert.ok(c1y<0&&c2y<0,`expected over-the-top arch above row, got c1y=${c1y}, c2y=${c2y}`);
  assert.equal(x1,1612);
  assert.equal(x2,712);
  // Upward vertical relation connects top of lower card to bottom of upper card.
  const up=nums(connectionPath('relation',{x:100,y:320},{x:100,y:50},size,size));
  assert.equal(up[1],320);
  assert.equal(up[7],160);
  assert.ok(up[3]<320&&up[5]>160);
});
