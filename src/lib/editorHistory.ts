/** Local-only undo/redo for unsaved newspaper presentation changes.
 * Firestore revisions are never undone implicitly.
 */
import type {NewspaperSlot} from './personalSlots';
import type {NewspaperDesign} from './personalDesign';

export type EditorialWorkingCopy={slots:NewspaperSlot[];design:NewspaperDesign};
const serialize=(copy:EditorialWorkingCopy)=>JSON.stringify(copy);
const clone=(copy:EditorialWorkingCopy):EditorialWorkingCopy=>JSON.parse(serialize(copy));

export class EditorialHistory{
  private past:EditorialWorkingCopy[]=[];
  private future:EditorialWorkingCopy[]=[];
  private current:EditorialWorkingCopy|null=null;
  constructor(private readonly limit=30){}
  reset(copy:EditorialWorkingCopy){
    this.current=clone(copy);
    this.past=[];
    this.future=[];
  }
  commit(copy:EditorialWorkingCopy){
    if(!this.current){this.reset(copy);return false;}
    if(serialize(this.current)===serialize(copy))return false;
    this.past.push(clone(this.current));
    if(this.past.length>this.limit)this.past.shift();
    this.current=clone(copy);
    this.future=[];
    return true;
  }
  undo(copy:EditorialWorkingCopy):EditorialWorkingCopy|null{
    // A pending drag/slider change is one undoable action, even before debounce.
    this.commit(copy);
    const previous=this.past.pop();
    if(!previous)return null;
    if(this.current)this.future.push(clone(this.current));
    this.current=clone(previous);
    return clone(previous);
  }
  redo(copy:EditorialWorkingCopy):EditorialWorkingCopy|null{
    // A new unsaved edit after undo creates a new branch; no stale redo.
    this.commit(copy);
    const next=this.future.pop();
    if(!next)return null;
    if(this.current)this.past.push(clone(this.current));
    this.current=clone(next);
    return clone(next);
  }
  hasUncommitted(copy:EditorialWorkingCopy){return !!this.current&&serialize(this.current)!==serialize(copy);}
  get canUndo(){return this.past.length>0;}
  get canRedo(){return this.future.length>0;}
}
