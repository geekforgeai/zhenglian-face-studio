// Distances from the photographic outline, in low-resolution sample cells.
// Only flat, connected studio background can be excluded. Enclosed bright
// strands, makeup and highlights must remain editable.
function portraitInterior(image,sx,sy,w,h,cols=103,rows=113){
  const count=cols*rows,dist=new Uint8Array(count).fill(100);
  const tiny=document.createElement('canvas');
  tiny.width=cols;tiny.height=rows;
  const ctx=tiny.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,sx+2,sy+2,w-4,h-4,0,0,cols,rows);
  const rgb=ctx.getImageData(0,0,cols,rows).data;
  const queue=new Uint16Array(count);
  let end=0;
  function add(i,prev){
    if(!dist[i])return;
    const a=i*4,b=prev*4;
    const r=rgb[a],g=rgb[a+1],blue=rgb[a+2];
    if(g<94||r-blue>64||blue-r>64||Math.abs(r-rgb[b])+Math.abs(g-rgb[b+1])+Math.abs(blue-rgb[b+2])>32)return;
    dist[i]=0;queue[end++]=i;
  }
  for(let y=0;y<rows;y++){
    add(y*cols,y*cols);add((y+1)*cols-1,(y+1)*cols-1);
  }
  for(let x=0;x<cols;x++)add(x,x);
  for(let j=0;j<end;j++){
    const i=queue[j],x=i%cols;
    if(x)add(i-1,i);
    if(x<cols-1)add(i+1,i);
    if(i>=cols)add(i-cols,i);
    if(i<count-cols)add(i+cols,i);
  }
  for(let i=0;i<count;i++){
    if(i<cols||i%cols===0||i%cols===cols-1)dist[i]=0;
    else dist[i]=Math.min(dist[i],1+dist[i-1],1+dist[i-cols],1+dist[i-cols-1],1+dist[i-cols+1]);
  }
  for(let i=count-cols-1;i>0;i--)
    if(dist[i])dist[i]=Math.min(dist[i],1+dist[i+1],1+dist[i+cols],1+dist[i+cols+1],1+dist[i+cols-1]);
  return (x,y)=>dist[Math.round(y)*cols+Math.round(x)]||0;
}
