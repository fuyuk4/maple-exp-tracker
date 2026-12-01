const assert = require("node:assert/strict");
const {template, find, observe} = require("../buff-alerts");
function row(ids, tick) {
  const width = 260, data = new Uint8ClampedArray(width*50*4);
  ids.forEach((id, slot) => {
    for (let y=0;y<40;y++) for (let x=0;x<40;x++) {
      const i = (width*(4+y)+width-(slot+1)*42+x)*4;
      for (let c=0;c<3;c++)
        data[i+c] = x>=8 && x<32 && y>=12 && y<28 ? tick :
          (id*63+(c+1)*id*37+Math.floor(x/4)*11+y*3)%256;
    }
  });
  return {width,height:50,data};
}
const first = row([1,2,3,4,5],18);
const watched = Array.from({length:5},(_,i)=>({
  ref:template(first,first.width-(i+1)*42+20,24,40),missing:0,armed:false
}));
function update(ids,tick) {
  const f=row(ids,tick);
  return watched.map(s=>observe(s,find(f,s.ref))).some(Boolean);
}
assert.equal(update([1,2,3,4,5],8),false);
assert.ok(watched.every(s=>s.armed));
assert.equal(update([1,2,4,5],7),false);
assert.equal(update([1,2,4,5],6),true);
assert.deepEqual(watched.map(s=>s.armed),[true,true,false,true,true]);
assert.equal(update([1,2,4,5],5),false);
assert.equal(update([1,2,3,4,5],18),false);
assert.equal(update([1,2,5],17),false);
assert.equal(update([1,2,5],16),true);
assert.equal(update([1,2,5],15),false);
console.log("Five buffs, countdown changes, compaction, refresh and grouped expiry passed.");
const {detect, advance} = require("../buff-alerts");
function framed(ids,tick){
  const f=row(ids,tick);
  ids.forEach((_,slot)=>{
    for(let y=0;y<40;y++) for(let x=0;x<40;x++){
      if(Math.min(x,y,39-x,39-y)>1) continue;
      const i=4*((y+4)*f.width+f.width-(slot+1)*42+x);
      f.data.fill(195,i,i+3);
    }
  });
  return f;
}
let states=[];
function scan(ids,n) {
  const f=framed(ids,n), tiles=detect(f);
  assert.equal(tiles.length,ids.length,"Automatically locates every framed icon");
  const next=advance(states,f,tiles);states=next.states;
  return next.expired;
}
assert.equal(scan([],0),false);
for(const t of [18,17]) assert.equal(scan([1,2,3,4,5],t),false);
assert.equal(states.filter(s=>s.armed).length,5);
assert.equal(scan([1,2,5],16),false);
assert.equal(scan([1,2,5],15),true);
assert.equal(scan([1,2,5],14),false);
assert.equal(states.filter(s=>s.armed).length,3);
