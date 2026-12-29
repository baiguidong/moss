export function planter({part,ball},x,y,z,s){
  const radius=s*.37
  const clay=x<0?'bd7759':'c9c5a7'
  part(`cone(${radius*.78},${radius},${s*.56})`,clay,x,y+.28*s,z)
  part(`pipe(${radius*1.05},${radius*.92},${s*.084})`,clay,x,y+.57*s,z)
  part(`cyl(${radius*.918},${s*.02})`,'49352b',x,y+.565*s,z)
  part(`cyl(${radius*.94},${s*.048})`,'8c5e46',x,y+.024*s,z)
  for(let j=0;j<12;j++){
    const a=j*2.4,r=s*(.12+j*.014)
    ball(j%2?'76614c':'58432e',x+r*Math.cos(a),y+s*.578,z+r*Math.sin(a),.032*s,.022*s,.026*s)
  }
  for(let i=0;i<14;i++){
    const a=i*2.4+x, u=Math.cos(a),v=Math.sin(a)
    const height=(.25+i*.06)*(s>1?1.18:.85)
    const reach=.87-i*.041
    function point(r,h,w=0){
      return '('+[s*(u*r-v*w),s*(v*r+u*w),s*(.57+h)].map(n=>n.toFixed(5)).join(',')+')'
    }
    const vein=[point(.06,0),point(reach*.15,height*.53)]
    const sections=[]
    for(let j=0;j<=12;j++){
      const t=j/12
      const width=.146*Math.sin(Math.PI*t)**.78*(s>.8?1:.86)
      const r=reach*(.29+.71*t)
      const h=height+(.31+height*.43)*t-.53*t*t
      vein.push(point(r,h+.003))
      const edge=[point(r,h)]
      if(j&&j!==12){
        for(const k of [-.56,-1])edge.push(point(r,h+width*(.25*k*k-.08*k),width*k))
        edge.push(point(r,h-.012))
        for(const k of [1,.56])edge.push(point(r,h+width*(.25*k*k-.08*k),width*k))
      }
      sections.push('['+edge.join(',')+']')
    }
    part('loft(['+sections.join(',')+']) | smooth(angle=45)', ['357553','438357','669142','255e48'][i%4],x,y,z)
    part('tube(['+vein.join(',')+'],r='+s*.008+',segs=6)','98ad60',x,y,z)
  }
}
