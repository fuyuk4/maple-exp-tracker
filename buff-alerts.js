(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MapleBuffAlerts = factory();
})(typeof window === "undefined" ? globalThis : window, function () {
  "use strict";
  // Sample the artwork, omitting the central countdown and outer tile border.
  function template(frame, x, y, size) {
    const points = [];
    for (let j = 1; j <= 9; j++) for (let i = 1; i <= 9; i++) {
      if (i >= 2 && i <= 8 && j >= 3 && j <= 7) continue;
      const dx = Math.round((i / 10 - .5) * size), dy = Math.round((j / 10 - .5) * size);
      const p = ((y + dy) * frame.width + x + dx) * 4;
      points.push([dx, dy, ...frame.data.slice(p, p + 3)]);
    }
    return {points, y, size};
  }
  function score(frame, ref, x, y) {
    // Fit a shared brightness multiplier, preserving colour and artwork detail.
    // A near-black patch must never match every dimmed icon.
    let dot=0, energy=0;
    for(const [dx,dy,r,g,b] of ref.points){
      const p=((y+dy)*frame.width+x+dx)*4, d=frame.data;
      dot+=r*d[p]+g*d[p+1]+b*d[p+2];energy+=r*r+g*g+b*b;
    }
    const gain=Math.max(.42,Math.min(1.9,dot/Math.max(1,energy)));
    if(dot/Math.max(1,energy)<.34) return Infinity;
    let sum = 0;
    for (const [dx, dy, r, g, b] of ref.points) {
      const i = ((y + dy) * frame.width + x + dx) * 4, d = frame.data;
      sum += Math.min(100, (Math.abs(d[i]-gain*r) + Math.abs(d[i+1]-gain*g) + Math.abs(d[i+2]-gain*b))/(3*gain));
    }
    return sum / ref.points.length;
  }
  // Classic status tiles have a light neutral frame on all four edges,
  // with a darker outline. Locate the rightmost tile, then follow its row.
  function detect(frame) {
    const {width:w,height:h,data} = frame;
    const light = new Uint8Array(w*h);
    for (let i=0;i<light.length;i++) {
      const r=data[i*4], g=data[i*4+1], b=data[i*4+2];
      light[i] = Math.min(r,g,b)>98 && Math.max(r,g,b)-Math.min(r,g,b)<48;
    }
    function fit(x,y,s) {
      if (x<1 || y<1 || x+s>=w || y+s>=h) return 0;
      const sides=[0,0,0,0], outer=[0,0,0,0], depth=Math.max(2,Math.round(s*.08));
      for (let k=1;k<=6;k++) {
        const t=Math.round(s*(.12+k*.105)), a=(y+t)*w+x, b=y*w+x+t;
        const offsets=[a,a+s-1,b,b+(s-1)*w], steps=[1,-1,w,-w];
        for(let j=0;j<4;j++){
          const p=offsets[j], d=steps[j];
          if (!light[p-d]) outer[j]++;
          for(let n=0;n<depth;n++) if(light[p+n*d]) {sides[j]++;break;}
        }
      }
      if (Math.min(...sides)<4 || outer.filter(v=>v>=3).length<3) return 0;
      return sides.reduce((a,b)=>a+b,0)+outer.reduce((a,b)=>a+b,0)*.5;
    }
    let best=null, confidence=0;
    for(let s=16;s<=Math.min(80,h-2);s++)
      for(let gap=1;gap<=Math.min(28,s*.65);gap++){
        const x=w-gap-s;
        for(let y=1;y<=Math.min(50,h-s-1);y++){
          // Cheap seed: top and right inner bands must both be light.
          const b=y*w+x+(s>>1), a=(y+(s>>1))*w+x+s-1;
          if (!(light[b]||light[b+w]||light[b+2*w]) ||
              !(light[a]||light[a-1]||light[a-2])) continue;
          const f=fit(x,y,s);
          if(f>confidence){ confidence=f;best={x,y,size:s}; }
        }
      }
    if (!best || confidence<29) return [];
    const tiles=[best];
    while(tiles.length<16){
      let next=null, val=0;
      for(let gap=0;gap<=Math.ceil(best.size*.28);gap++){
        const x=tiles.at(-1).x-best.size-gap;
        const f=fit(x,best.y,best.size);
        if(f>val){val=f;next={...best,x};}
      }
      if(val<27) break;
      tiles.push(next);
    }
    return tiles;
  }
  // Match only among detected tiles. One tile can sustain only one effect.
  function advance(previous, frame, detected, now) {
    const tiles=detected.slice();
    // A dim border can break the contiguous row. Recover only *known artwork*
    // at previously occupied slots; do not enroll scenery as a new buff.
    for(const s of previous){
      const t=s.tile;
      if(tiles.some(a=>Math.abs(a.x-t.x)<t.size/2)) continue;
      const x=t.x+(t.size>>1), y=t.y+(t.size>>1);
      if(previous.some(p=>Math.abs(p.ref.size-t.size)<=4 && score(frame,p.ref,x,y)<17))
        tiles.push(t);
    }
    const centers=tiles.map(({x,y,size})=>[x+(size>>1),y+(size>>1)]);
    const pairs=[];
    previous.forEach((s,i)=>tiles.forEach((t,j)=>{
      if(Math.abs(s.ref.size-t.size)>4) return;
      const [x,y]=centers[j], d=score(frame,s.ref,x,y);
      if(d<32) pairs.push({i,j,d});
      // If the artwork fades but the tile outline is still in the same place,
      // prefer continued occupancy to a false expiry. Artwork matches go first
      // so that normal row compaction still follows the surviving effects.
      else if(j<detected.length && Math.abs(s.tile.x-t.x)<=3 &&
              Math.abs(s.tile.y-t.y)<=3) pairs.push({i,j,d:100});
    }));
    const used=new Set(), matched=new Set(), states=[];
    for(const {i,j} of pairs.sort((a,b)=>a.d-b.d)){
      if(used.has(j)||matched.has(i)) continue;
      used.add(j);matched.add(i);
      states.push({...previous[i], armed:true,missing:0,tile:tiles[j]});
    }
    let expired=false;
    previous.forEach((s,i)=>{
      if(matched.has(i)||!s.armed) return;
      // Require continuous evidence: never infer expiry across a suspended tab.
      const since=s.missing && now-s.lastCheck<=1500 ? s.since : now;
      const missing=since===now ? 1 : s.missing+1;
      if(missing>=5 && now-since>=3000) expired=true;
      else states.push({...s,missing,since,lastCheck:now});
    });
    tiles.forEach((tile,j)=>{
      if(!used.has(j) && j<detected.length) states.push({ref:template(frame,...centers[j],tile.size),armed:false,missing:0,tile});
    });
    // A full row with different-looking artwork is not evidence of a loss.
    return {states,expired};
  }
  function mount({document, window, video, active}) {
    const q = id => document.querySelector("#buff" + id);
    const preview = q("Preview"), status = text => { q("Status").textContent = text; };
    const scratch = document.createElement("canvas"), anchor = document.createElement("canvas");
    const thumbnails = new WeakMap();
    let watched = [], reference, dims, audio, last, source;
    function reset() {
      watched=[]; last=null; reference=null; preview.hidden=true;
      status("Waiting for a clear game window.");
    }
    async function unlock() {
      audio ||= new window.AudioContext();
      await audio.resume();
    }
    function ring() {
      const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime;
      osc.frequency.setValueAtTime(740,t);
      osc.frequency.setValueAtTime(988,t+.12);
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.exponentialRampToValueAtTime(.14,t+.02);
      gain.gain.exponentialRampToValueAtTime(.0001,t+.45);
      osc.connect(gain); gain.connect(audio.destination); osc.start(t); osc.stop(t+.46);
    }
    function crop(canvas,x,y,w,h) {
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(video,x,y,w,h,0,0,w,h);
      return ctx.getImageData(0,0,w,h);
    }
    // The fixed mini-map header doubles as a visible-game check on fades and alt-tab.
    function header() { return crop(anchor,4,4,76,14); }
    function readable() {
      const now = header().data;
      let good = 0;
      for (let i=0;i<now.length;i+=4)
        if (Math.abs(now[i]-reference[i])+Math.abs(now[i+1]-reference[i+1])+Math.abs(now[i+2]-reference[i+2])<72) good++;
      return good > now.length/4*.75;
    }
    function usable() {return active() && video.readyState >= 2 && video.videoWidth >= 100 && video.videoHeight >= 100;}
    function tick() {
      if (!usable()) { if(reference || watched.length) reset(); return; }
      const key=`${video.videoWidth}:${video.videoHeight}`;
      if(source!==video.srcObject || dims!==key){reset();source=video.srcObject;dims=key;}
      const stamp = video.getVideoPlaybackQuality?.().totalVideoFrames ?? video.currentTime;
      if (stamp === last) return;
      last = stamp;
      if (reference && !readable()) { reset(); return; }
      const w=Math.min(video.videoWidth,Math.max(600,Math.ceil(video.videoWidth*.35)));
      const f=crop(scratch,video.videoWidth-w,0,w,Math.min(140,video.videoHeight));
      const tiles=detect(f);
      if(tiles.length && !reference) reference=header().data;
      const next=advance(watched,f,tiles,window.performance.now()); watched=next.states;
      if(next.expired && q("Sound").checked && audio?.state==="running") ring();
      const visible=watched.filter(s=>s.armed).sort((a,b)=>a.tile.x-b.tile.x);
      const msg=visible.length ? `${visible.length} active effect${visible.length===1?"":"s"}` : "No active effects detected.";
      if(q("Status").textContent!==msg) status(msg);
      preview.hidden=!visible.length;
      if(!visible.length) return;
      preview.width=visible.length*44; preview.height=40;
      const ctx=preview.getContext("2d");
      visible.forEach(({tile:{x,y,size},ref,missing},i)=>{
        let icon=thumbnails.get(ref);
        if(!icon){icon=document.createElement("canvas");icon.width=icon.height=40;thumbnails.set(ref,icon);}
        if(!missing) icon.getContext("2d").drawImage(scratch,x,y,size,size,0,0,40,40);
        ctx.drawImage(icon,i*44,0);
      });
    }
    q("Test").addEventListener("click", async () => {
      try { await unlock(); ring(); } catch { status("Could not play sound. Check browser audio permissions."); }
    });
    const timer=window.setInterval(tick,500);
    return {reset,prepareSound(){unlock().catch(()=>{});}, dispose() {window.clearInterval(timer);reset(); audio?.close();}};
  }
  return {mount, detect, advance};
});
