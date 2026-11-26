/** Generate a portable PNG of one closed survey question for article insertion. */
export type SurveyChartKind='table'|'bar'|'pie'|'band';
export type SurveyChartInput={
  title:string; question:string; labels:string[]; counts:number[]; respondents:number;
};
const PALETTE=['#2563eb','#0d9488','#d97706','#9333ea','#db2777','#64748b','#16a34a','#dc2626'];
export async function renderSurveyChartPng(input:SurveyChartInput,kind:SurveyChartKind):Promise<string>{
  if(!input.labels.length||input.labels.length!==input.counts.length)throw Error('결과 보기를 확인해 주세요.');
  if(input.labels.length>12)throw Error('보기는 최대 12개까지 표시할 수 있습니다.');
  const w=960,h=kind==='table'?Math.max(400,240+input.labels.length*50):580;
  const canvas=document.createElement('canvas');canvas.width=w*2;canvas.height=h*2;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('차트 그리기를 사용할 수 없습니다.');
  ctx.scale(2,2);
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#0f172a';ctx.font='bold 34px sans-serif';ctx.fillText(String(input.title).slice(0,32),45,66);
  ctx.font='23px sans-serif';ctx.fillStyle='#334155';ctx.fillText(String(input.question).slice(0,57),45,110);
  ctx.font='19px sans-serif';ctx.fillText('응답자 '+input.respondents+'명',45,147);
  const total=input.counts.reduce((a,b)=>a+Math.max(0,b),0);
  const percent=(n:number)=>total?Math.round(Math.max(0,n)/total*100):0;
  if(kind==='pie'){
    let angle=-Math.PI/2;const cx=340,cy=342,r=174;
    input.counts.forEach((value,i)=>{
      const next=angle+(total?Math.PI*2*Math.max(0,value)/total:0);
      if(next>angle){ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,angle,next);ctx.closePath();ctx.fillStyle=PALETTE[i%PALETTE.length];ctx.fill();}
      angle=next;
    });
    input.labels.forEach((label,i)=>{
      const y=210+i*31;
      ctx.fillStyle=PALETTE[i%PALETTE.length];ctx.fillRect(585,y-15,18,18);
      ctx.fillStyle='#0f172a';ctx.font='18px sans-serif';ctx.fillText(label.slice(0,18),616,y);
      ctx.fillText(percent(input.counts[i])+'%',840,y);
    });
  }else if(kind==='band'){
    const x=45,y=300,bw=870,bh=100;let offset=0;
    input.counts.forEach((value,i)=>{
      const fraction=total?Math.max(0,value)/total:0;const width=bw*fraction;
      ctx.fillStyle=PALETTE[i%PALETTE.length];ctx.fillRect(x+offset,y,width,bh);offset+=width;
    });
    input.labels.forEach((label,i)=>{
      const col=i%3,row=Math.floor(i/3),y=448+row*32,x=55+col*290;
      ctx.fillStyle=PALETTE[i%PALETTE.length];ctx.fillRect(x,y-15,18,18);
      ctx.fillStyle='#0f172a';ctx.font='17px sans-serif';ctx.fillText(label.slice(0,15)+' '+percent(input.counts[i])+'%',x+28,y);
    });
  }else{
    const row=Math.min(46,Math.floor(320/input.labels.length));
    input.labels.forEach((label,i)=>{
      const y=195+i*(kind==='table'?50:row+8);
      ctx.fillStyle='#334155';ctx.font='19px sans-serif';ctx.fillText(label.slice(0,22),45,y+18);
      if(kind==='bar'){
        ctx.fillStyle='#e2e8f0';ctx.fillRect(290,y,510,row*0.7);
        ctx.fillStyle=PALETTE[i%PALETTE.length];ctx.fillRect(290,y,510*(total?Math.max(0,input.counts[i])/Math.max(...input.counts,1):0),row*0.7);
      }
      ctx.fillStyle='#0f172a';ctx.font='bold 19px sans-serif';ctx.fillText(String(input.counts[i])+'표 ('+percent(input.counts[i])+'%)',kind==='table'?620:810,y+18);
    });
    if(kind==='table'){
      ctx.strokeStyle='#cbd5e1';ctx.strokeRect(35,165,890,input.labels.length*50+20);
    }
  }
  return canvas.toDataURL('image/png');
}
