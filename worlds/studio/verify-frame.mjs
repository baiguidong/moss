// A paused WebGL canvas keeps its composited image, but not necessarily its drawing buffer.
export async function readFrame(page, width=300, height=168) {
  const picture=await page.locator('.world-stage canvas').screenshot({
    style:'.moss-world > :not(.world-stage){visibility:hidden!important}',
  })
  return page.evaluate(async ({src,width,height})=>{
    const image=new Image()
    image.src=src
    await image.decode()
    const canvas=document.createElement('canvas')
    canvas.width=width
    canvas.height=height
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(image,0,0,width,height)
    const pixels=new Uint32Array(ctx.getImageData(0,0,width,height).data.buffer)
    const intensity=(x,y,w,h)=>{
      const data=ctx.getImageData(x,y,w,h).data
      let sum=0
      for(let i=0;i<data.length;i+=4)sum+=data[i]+data[i+1]+data[i+2]
      return sum/(w*h*3)
    }
    return {
      colors:new Set(pixels).size,
      hash:pixels.reduce((sum,pixel)=>sum+pixel,0),
      room:intensity(0,0,width,height),
      window:intensity(Math.round(width*.39),Math.round(height*.177),Math.round(width*.23),Math.round(height*.117)),
    }
  },{src:'data:image/png;base64,'+picture.toString('base64'),width,height})
}
