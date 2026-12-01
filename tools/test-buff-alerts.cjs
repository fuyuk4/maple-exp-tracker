const assert = require("node:assert/strict");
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
let states=[],now=0;
function step(f,tiles=detect(f)){
  const next=advance(states,f,tiles,now+=500);states=next.states;
  return next.expired;
}
function scan(ids,n) {
  const f=framed(ids,n), tiles=detect(f);
  assert.equal(tiles.length,ids.length,"Automatically locates every framed icon");
  return step(f,tiles);
}
assert.equal(scan([],0),false);
for(const t of [18,17]) assert.equal(scan([1,2,3,4,5],t),false);
assert.equal(states.filter(s=>s.armed).length,5);
assert.equal(scan([1,2,5],16),false);
for(let i=0;i<5;i++) assert.equal(scan([1,2,5],15),false);
assert.equal(scan([1,2,5],15),true);
assert.equal(scan([1,2,5],14),false);
assert.equal(states.filter(s=>s.armed).length,3);
// The second tile darkens below the border threshold: row enumeration stops
// at one, although three pieces of artwork are still on screen.
const dim=framed([1,2,5],0);
for(let y=4;y<44;y++) for(let x=dim.width-84;x<dim.width-44;x++){
  const p=(y*dim.width+x)*4;
  for(let c=0;c<3;c++) dim.data[p+c]*=.45;
}
assert.equal(detect(dim).length,1);
for(let i=0;i<12;i++){
  assert.equal(step(dim),false);
  assert.equal(states.filter(s=>s.armed && !s.missing).length,3);
}
// A completely invisible row must keep its count and thumbnails through
// short blink phases and must not chime or re-enroll on its return.
for(let cycle=0;cycle<3;cycle++){
  for(let i=0;i<4;i++){assert.equal(scan([],0),false);assert.equal(states.length,3);}
  assert.equal(scan([1,2,5],9),false);
  assert.ok(states.every(s=>s.armed && !s.missing));
}
for(let i=0;i<6;i++) assert.equal(scan([],0),false);
now+=10000; // stale interval is not continuous evidence
for(let i=0;i<6;i++) assert.equal(scan([],0),false);
assert.equal(scan([],0),true);
assert.equal(scan([],0),false);
assert.equal(states.length,0);
console.log("Blinking borders, held thumbnails/count, row shifts and sustained expiry passed.");
