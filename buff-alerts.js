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
    let sum = 0;
    for (const [dx, dy, r, g, b] of ref.points) {
      const i = ((y + dy) * frame.width + x + dx) * 4, d = frame.data;
      sum += Math.min(100, (Math.abs(d[i]-r) + Math.abs(d[i+1]-g) + Math.abs(d[i+2]-b))/3);
    }
    return sum / ref.points.length;
  }
  function find(frame, ref) {
    let best = Infinity;
    const pad = Math.ceil(ref.size * .4);
    for (let x = pad; x < frame.width-pad; x++)
      best = Math.min(best, score(frame, ref, x, ref.y));
    return best;
  }
  function observe(state, distance) {
    if (distance < 19) {
      state.armed = true;
      state.missing = 0;
    } else if (distance < 34) state.missing = 0; // ambiguous artwork
    else if (state.armed && ++state.missing >= 2) {
      state.armed = false;
      return true;
    }
    return false;
  }
  function mount({document, window, video, active}) {
    const q = id => document.querySelector("#buff" + id);
    const preview = q("Preview"), status = text => { q("Status").textContent = text; };
    const scratch = document.createElement("canvas"), anchor = document.createElement("canvas");
    let watched = [], frozen, reference, dims, timer, audio, last, source;
    function reset() {
      watched.forEach(s => { s.armed = false; s.missing = 0; });
      last = null;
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
      if (!usable() || source !== video.srcObject || dims !== `${video.videoWidth}:${video.videoHeight}`) {
        reset(); status("Waiting for the calibrated game window. Capture again after resizing or reconnecting."); return;
      }
      const stamp = video.getVideoPlaybackQuality?.().totalVideoFrames ?? video.currentTime;
      if (stamp === last) return;
      last = stamp;
      if (!readable()) { reset(); status("Waiting for a clear game HUD."); return; }
      const f = crop(scratch,video.videoWidth-frozen.width,0,frozen.width,frozen.height);
      let expired = false;
      for (const s of watched) if (observe(s,find(f,s.ref))) expired = true;
      if (expired) ring();
      status(`${watched.filter(s=>s.armed).length} active / ${watched.length} watched`);
    }
    function clear() {
      if (timer != null) window.clearInterval(timer);
      timer = null; watched = []; frozen = null; preview.hidden = true; reset();
      status("No buffs selected.");
    }
    q("Clear").addEventListener("click", clear);
    q("Test").addEventListener("click", async () => {
      try { await unlock(); ring(); } catch { status("Could not play sound. Check browser audio permissions."); }
    });
    q("Setup").addEventListener("click", async () => {
      if (!usable()) return status("Share the game window and resume tracking first.");
      try { await unlock(); } catch { return status("Allow browser audio before selecting buffs."); }
      if (!usable()) return;
      const key = `${video.videoWidth}:${video.videoHeight}`;
      if (key !== dims || source !== video.srcObject) clear();
      dims = key; source = video.srcObject; reference = header().data;
      const w = Math.min(video.videoWidth,Math.max(600,Math.ceil(video.videoWidth*.35)));
      frozen = crop(preview,video.videoWidth-w,0,w,Math.min(180,video.videoHeight));
      preview.hidden = false; status("Click the center of each active buff to watch it.");
    });
    preview.addEventListener("click", e => {
      if (!frozen) return;
      const rect = preview.getBoundingClientRect(), size = Number(q("Size").value);
      const x = Math.round((e.clientX-rect.left)*frozen.width/rect.width);
      const y = Math.round((e.clientY-rect.top)*frozen.height/rect.height);
      const pad = Math.ceil(size*.4);
      if (!Number.isFinite(size) || size<16 || size>96 || x<pad || y<pad ||
          x+pad>=frozen.width || y+pad>=frozen.height) return status("Choose a valid size and click inside a complete icon.");
      if (watched.some(s => score(frozen,s.ref,x,y)<15)) return status("Already watching this artwork.");
      watched.push({ref:template(frozen,x,y,size),armed:false,missing:0});
      const ctx = preview.getContext("2d"); ctx.strokeStyle = "#00ffaa";
      ctx.strokeRect(x-size/2,y-size/2,size,size);
      status(`Watching ${watched.length} buff(s).`);
      if (timer == null) timer = window.setInterval(tick,500);
      tick();
    });
    return {reset, dispose() {clear(); audio?.close();}};
  }
  return {mount, template, find, observe};
});
