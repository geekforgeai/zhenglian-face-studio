const $=id=>document.getElementById(id);
function active(el,yes){
  el.classList.toggle('on',!!yes);el.setAttribute('aria-pressed',String(!!yes));
}
function clip(n){return Math.max(-1,Math.min(1,n));}
function adjust(start,t,answer=0){
    if(!answer)return t;
    if(!t)return start;
    const a=answer/100;
    if(t===a)return 0;
    if(t*a<0)return start+t*(1-Math.abs(start));
    if(t/a<1)return start*(1-t/a);
    const remainder=1-Math.abs(a);
    const q=(t-a)/remainder,k=Math.min(1,Math.abs(start/a)*remainder);
    return clip(q*(k+(1-k)*Math.abs(q)));
  }
const Rounds={adjust};
