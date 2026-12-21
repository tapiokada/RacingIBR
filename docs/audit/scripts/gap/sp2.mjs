const SP_GAP = { free: 3, base: 0.8, perM: 0.07 }; const spDrain=(g)=>g>SP_GAP.free?SP_GAP.base+SP_GAP.perM*g:0; const spWall=(v)=>3+0.2*v;
for (const pct of [0.5,1,2,3,5]) { const v=33; const rate=v*pct/100; let gap=0,sp=100,t=0; while(sp>0&&t<3600){t+=0.1;gap+=rate*0.1;sp-=spDrain(gap)*0.1;} console.log(`ペース差${pct}%: 決着 ${t.toFixed(0)}s 差${gap.toFixed(0)}m`); }
for (const g of [5,10,20,30,50,100]) console.log('gap',g,'drain/s',spDrain(g).toFixed(2),'100%まで',(100/spDrain(g)).toFixed(0)+'s');
for (const v of [3,6,10,20]) console.log('wall impact',v,'->',spWall(v).toFixed(1)+'%');
