import React,{useLayoutEffect,useRef} from 'react';
import './Editing.css';

// Keep focus, selections and open menus mounted when scrolling across the dock point.
export default function FloatingTools({children,writing=false,enabled=true}:{
  children:React.ReactNode;writing?:boolean;enabled?:boolean
}){
  const anchor=useRef<HTMLDivElement>(null),bar=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const space=anchor.current!,dock=bar.current!,area=space.parentElement!;
    const nav=space.closest('.wp-teacher')?document.querySelector<HTMLElement>('.wp-desk-nav'):null;
    let ticket=0;
    const layout=()=>{
      ticket=0;
      const rect=space.getBoundingClientRect();
      if(!rect.width){dock.removeAttribute('style');space.style.height='';return;}
      const top=Math.max(0,nav?.getBoundingClientRect().bottom??0)+6;
      const edge=area.getBoundingClientRect().bottom;
      const floating=enabled&&rect.top<=top&&edge>top;
      dock.classList.toggle('is-floating',floating);
      if(floating){
        dock.style.width=rect.width+'px';
        dock.style.left=rect.left+'px';
        const height=dock.offsetHeight;
        space.style.height=height+'px';
        dock.style.top=Math.min(top,edge-height)+'px';
      }else{
        space.style.height='';
        dock.removeAttribute('style');
      }
      area.style.setProperty('--wp-tool-offset',(top+dock.offsetHeight+12)+'px');
    };
    const schedule=()=>{if(!ticket)ticket=requestAnimationFrame(layout);};
    const observer=new ResizeObserver(schedule);
    for(const node of [space,dock,area,nav])if(node)observer.observe(node);
    window.addEventListener('scroll',schedule,true);
    window.addEventListener('resize',schedule);
    layout();
    return ()=>{
      observer.disconnect();cancelAnimationFrame(ticket);
      window.removeEventListener('scroll',schedule,true);
      window.removeEventListener('resize',schedule);
      area.style.removeProperty('--wp-tool-offset');
    };
  },[enabled]);
  return <div className="wp-dock-space" ref={anchor}>
    <div role="group" aria-label="편집 도구 모음" ref={bar}
      className={'wp-dock'+(writing?' wp-writing-dock':'')}>{children}</div>
  </div>;
}
