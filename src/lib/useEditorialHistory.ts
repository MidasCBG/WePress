import {useEffect,useRef,useState} from 'react';
import {EditorialHistory,type EditorialWorkingCopy} from './editorHistory';

/** Local presentation history, grouped after short pauses during sliders/drags.
 * Reset when the remote document changes or after a successful save.
 */
export function useEditorialHistory(copy:EditorialWorkingCopy|null,enabled:boolean){
  const history=useRef(new EditorialHistory(30));
  const [,setTick]=useState(0);
  useEffect(()=>{
    if(!copy||!enabled)return;
    const id=window.setTimeout(()=>{
      if(history.current.commit(copy))setTick(n=>n+1);
    },350);
    return ()=>window.clearTimeout(id);
  },[copy?.slots,copy?.design,enabled]);
  const reset=(next:EditorialWorkingCopy)=>{
    history.current.reset(next);setTick(n=>n+1);
  };
  const undo=():EditorialWorkingCopy|null=>{
    if(!copy)return null;
    const next=history.current.undo(copy);
    if(next)setTick(n=>n+1);
    return next;
  };
  const redo=():EditorialWorkingCopy|null=>{
    if(!copy)return null;
    const next=history.current.redo(copy);
    if(next)setTick(n=>n+1);
    return next;
  };
  return {reset,undo,redo,
    canUndo:!!copy&&(history.current.canUndo||history.current.hasUncommitted(copy)),
    canRedo:history.current.canRedo&&!copy?false:history.current.canRedo};
}
