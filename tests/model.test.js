const c=require('../src-core.js');
const p={watts:150,mass:80,crr:0.005,cda:0.4,vmax:12,heightFactor:0.6};
console.log('calm km/h',(c.speedForPower(p,0)*3.6).toFixed(1),'head5',(c.speedForPower(p,5)*3.6).toFixed(1),'tail5',(c.speedForPower(p,-5)*3.6).toFixed(1));
// straight line north 10km, wind FROM north 6 m/s
const coords=[];for(let i=0;i<=100;i++)coords.push([127,37.5+i*0.0009]);
const segs=c.segmentize(coords);
const st=[{lon:127,lat:37.5,t:[0,3600,7200,10800],spd:[6,6,6,6],dir:[0,0,0,0]}];
const W=c.makeWindField(st);
const n=c.simulate(segs,W,0,p);
const rev=c.simulate(c.segmentize([...coords].reverse()),W,0,p);
console.log('dist',n.dist.toFixed(0),'northbound min',(n.time/60).toFixed(1),'head',n.avgHead.toFixed(2),'southbound min',(rev.time/60).toFixed(1),'head',rev.avgHead.toFixed(2),'calm',(c.calmTime(segs,p)/60).toFixed(1));
console.log('bearing east',c.bearing([127,37.5],[127.01,37.5]).toFixed(1));
// direction interpolation across north: 350 -> 10 should be ~0 not 180
const W2=c.makeWindField([{lon:127,lat:37.5,t:[0,3600],spd:[5,5],dir:[350,10]}]);
const w=W2(127,37.5,1800);console.log('interp from deg',((Math.atan2(-w.u,-w.v)/Math.PI*180+360)%360).toFixed(1));
