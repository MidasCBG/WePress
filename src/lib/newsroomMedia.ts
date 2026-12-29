import type {ArticleChart} from './personalArticleCharts';
import type {ArticleImagePosition} from './articleImagePositions';

/** Keep existing Firestore queries alive when reporters submit one at a time.
 * Drop stale callbacks on removal, logout and reconnection. A sealed edition
 * only needs one server-confirmed copy, including any still in flight. */
export type MediaSource='articleImages'|'articleCharts'|'articleMedia';
const sources:MediaSource[]=['articleImages','articleCharts','articleMedia'];
type Batch={
  ids:string[];ready:Set<MediaSource>;failed:boolean;stopped:boolean;stops:Array<()=>void>;
};
export type MediaWatch=(source:MediaSource,ids:string[],
  receive:(docs:Map<string,any>|null)=>void,fail:()=>void)=>()=>void;

export function mediaSubscriptions(watch:MediaWatch,
  render:(data:{photos:Record<string,string>;charts:Record<string,ArticleChart[]>;positions:Record<string,ArticleImagePosition[]>},
    ready:boolean,failed:boolean)=>void){
  const groups=new Set<Batch>();
  const values=new Map<MediaSource,Map<string,any>>(sources.map(s=>[s,new Map()]));
  let needed:string[]=[],sealed=false,closed=false;
  function stop(batch:Batch){
    batch.stopped=true;
    for(const off of batch.stops.splice(0))off();
  }
  function renderState(){
    if(closed)return;
    const pick=(source:MediaSource)=>Object.fromEntries(needed.map(id=>[id,values.get(source)!.get(id)]).filter(([,v])=>v!=null));
    const failed=[...groups].some(b=>b.failed);
    const ready=!failed&&[...groups].every(b=>b.ready.size===sources.length);
    render({photos:pick('articleImages'),charts:pick('articleCharts'),positions:pick('articleMedia')},ready,failed);
    if(sealed&&ready)groups.forEach(stop);
  }
  function update(ids:string[],published:boolean){
    if(closed)return;
    const wanted=new Set(ids);
    needed=[...wanted];
    const restart=sealed&&!published;
    sealed=published;
    for(const batch of groups){
      if(restart||batch.ids.some(id=>!wanted.has(id))){
        groups.delete(batch);
        stop(batch);
        for(const id of batch.ids)values.forEach(map=>map.delete(id));
      }
    }
    const missing=new Set(needed);
    for(const batch of groups)batch.ids.forEach(id=>missing.delete(id));
    const fresh=[...missing];
    for(let i=0;i<fresh.length;i+=30){
      const batch:Batch={ids:fresh.slice(i,i+30),ready:new Set(),failed:false,stopped:false,stops:[]};
      groups.add(batch);
      for(const source of sources){
        const active=()=>!closed&&groups.has(batch)&&!batch.stopped;
        batch.stops.push(watch(source,batch.ids,docs=>{
          if(!active())return;
          if(docs===null)batch.ready.delete(source);
          else{
            const map=values.get(source)!;
            for(const id of batch.ids){
              if(docs.has(id))map.set(id,docs.get(id));
              else map.delete(id);
            }
            batch.ready.add(source);
          }
          renderState();
        },()=>{
          if(!active())return;
          batch.failed=true;
          stop(batch);
          renderState();
        }));
      }
    }
    renderState();
  }
  return {update,close(){closed=true;groups.forEach(stop);groups.clear();values.clear();}};
}
