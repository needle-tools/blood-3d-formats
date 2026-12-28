// node docs/first-visit.mjs: draws the diagram in README.md, light and dark. The numbers are those of measurements.md
import {writeFileSync} from "node:fs";
const M=["DamagedHelmet","FlightHelmet","A Beautiful Game"];
// ms until the first picture: [three.js, blood-gltf]
const DATA={"iPad Pro M1":[[2351,559],[4910,852],[4518,958]],"Mac mini M4":[[894,185],[886,324],[907,285]],"RTX 3060 Ti":[[844,235],[1112,385],[1852,389]]};
const THEMES={light:{bg:"#ffffff",ink:"#191919",dim:"#666666",line:"#c2c2c2",stock:"#a3a3a3",ours:"#d3323b"},dark:{bg:"#191919",ink:"#efefef",dim:"#9c9c9c",line:"#474747",stock:"#737373",ours:"#e5484d"}};
const time=v=>v>=1000?(v/1000).toFixed(1)+" s":v+" ms",W=860,LEFT=250,WIDE=520,MAX=4910;
for(const [mode,c] of Object.entries(THEMES)){
 const text=(x,y,s,{size=13,fill=c.ink,anchor="start",bold}={})=>`<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}"${bold?' font-weight="600"':""}>${s}</text>`;
 const bar=(y,v,fill)=>{const w=Math.max(4,v/MAX*WIDE);return`<path d="M${LEFT} ${y}h${(w-4).toFixed(1)}a4 4 0 0 1 4 4v3a4 4 0 0 1 -4 4h${(4-w).toFixed(1)}z" fill="${fill}"/>`+text((LEFT+w+7).toFixed(1),y+10,time(v),fill===c.ours?{size:12,bold:true}:{size:12,fill:c.dim})};
 let s=text(24,34,"First visit",{size:17,bold:true})+text(24,55,"Time until the first picture. Shorter is better.",{fill:c.dim})+[[c.stock,"three.js",620],[c.ours,"blood-gltf",710]].map(([f,n,x])=>`<rect x="${x}" y="24" width="11" height="11" rx="3" fill="${f}"/>`+text(x+17,34,n,{fill:c.dim})).join("");
 let y=84;for(const [device,rows] of Object.entries(DATA)){s+=text(24,y+16,device,{size:14,bold:true})+`<path d="M${LEFT-.5} ${y-3}v${rows.length*36-6}" stroke="${c.line}"/>`;rows.forEach(([a,b],i)=>{const t=y+i*36;s+=text(LEFT-10,t+16.5,M[i],{anchor:"end"})+bar(t,a,c.stock)+bar(t+13,b,c.ours)});y+=rows.length*36+18}
 writeFileSync(new URL(`first-visit-${mode}.svg`,import.meta.url),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${y}" width="${W}" height="${y}" role="img" aria-label="Time until the first picture on a first visit, with three.js and with blood-gltf" font-family="system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"><rect width="${W}" height="${y}" rx="10" fill="${c.bg}"/>${s}</svg>\n`)}
