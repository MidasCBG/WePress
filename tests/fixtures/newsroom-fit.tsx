import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../src/style.css';
import PageStudio from '../../src/PageStudio';
import {defaultDesign} from '../../src/lib/personalDesign';
import ManuscriptReader from '../../src/ManuscriptReader';

const canvas=document.createElement('canvas');
canvas.width=400;canvas.height=250;
const image=canvas.toDataURL('image/jpeg'),chart=canvas.toDataURL('image/png');
const extras=[{id:'photo-2',title:'사진 2',imageData:image},
  ...[1,2].map(n=>({id:'chart-'+n,title:'조사 '+n,imageData:chart}))];
const article={id:'one',authorUid:'one',title:'우리 학교',subtitle:'가을 이야기',content:'짧은 글',submitted:true,updatedAtToken:null};
const slots=['one','two',null].map((articleId,n)=>({articleId,slotId:'slot-'+(n+1),
  x:n*33,y:0,width:32,height:55,reservedArticleId:null}));
function Fixture(){
  const [text,setText]=useState(article.content);
  const [design,setDesign]=useState(defaultDesign('학교 소식'));
  const [photos,setPhotos]=useState(false);
  const [mode,setMode]=useState('ready');
  const [open,setOpen]=useState(false);
  const [zoom,setZoom]=useState(1);
  return <>
    <textarea aria-label="원고" onChange={e=>setText(e.target.value)}/>
    <button onClick={()=>setPhotos(!photos)}>사진</button>
    <button onClick={()=>setMode('fail')}>오류</button>
    <button onClick={()=>setMode('loading')}>대기</button>
    <button onClick={()=>setMode('ready')}>연결</button>
    <button onClick={()=>setZoom(0.6)}>축소</button>
    <button onClick={()=>setOpen(true)}>원문 전체 보기</button>
    {open&&<ManuscriptReader article={{...article,content:text}} photo={image} extras={extras} positions={[]} onClose={()=>setOpen(false)}/>}
    <div className="wp-workspace" style={{width:840}}>
      <PageStudio zoom={zoom*100} onZoom={z=>setZoom(z/100)} onUndo={()=>{}} onRedo={()=>{}}
        canUndo={false} canRedo={false} label="편집 지면" changeDesign={setDesign} articles={[{...article,content:text},{...article,id:'two',authorUid:'two'}]}
        slots={slots} photos={photos?{one:mode==='fail'?'data:image/jpeg;base64,AAAA':image}:{}}
        mediaReady={mode!=='loading'} charts={photos?{one:extras}:{}} selected="one"
        design={design} disabled={false} onSelect={()=>{}} onChange={()=>{}}
        onMediaChange={(id,key,placement)=>setDesign(d=>({...d,media:{[id]:{...d.media?.[id],[key]:placement}}}))}/>
    </div>
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
