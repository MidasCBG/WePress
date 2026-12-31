import {ProductionFlow} from './ProductionFlow';
import React from 'react';
import {BookOpen,Download,FileText,Printer,School,GraduationCap} from 'lucide-react';
import {APP_VERSION} from './version';
import {FOLDER_RULE,QUICK_START,USER_GUIDE_SECTIONS,GUIDE_TROUBLESHOOTING,renderUserGuideHtml}
  from './lib/userGuideContent';

/**
 * Standalone, bookmarkable guide window. It intentionally requires no Google
 * login and does not mount the classroom or any Firebase account.
 */
export default function GuideStandalone(){
  const download=()=>{
    const blob=new Blob([renderUserGuideHtml(APP_VERSION)],
      {type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download=`WePress_위프레스_사용설명서_${APP_VERSION}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <div className="min-h-screen bg-slate-50 text-slate-900">
    <header className="sticky top-0 z-10 bg-stone-900 text-white shadow-md print:hidden">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <BookOpen size={21} className="text-amber-300"/>
          <div>
            <h1 className="font-extrabold text-sm sm:text-base">WePress 쉬운 사용법</h1>
            <p className="text-[11px] text-stone-300">선생님·학생 안내서 · {APP_VERSION}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={download} className="inline-flex gap-1.5 items-center rounded-lg border border-stone-500 px-3 py-2 text-xs font-bold hover:bg-stone-800">
            <Download size={15}/> 설명서 저장
          </button>
          <button type="button" onClick={()=>window.print()} className="inline-flex gap-1.5 items-center rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-stone-950 hover:bg-amber-300">
            <Printer size={15}/> 인쇄·PDF
          </button>
        </div>
      </div>
    </header>
    <main className="mx-auto max-w-5xl px-4 py-5 sm:py-8 space-y-6">
      <ProductionFlow/>
      <div className="rounded-2xl border border-indigo-200 bg-white p-4 sm:p-6">
        <h2 className="font-extrabold text-xl text-indigo-950">사용법을 보면서 따라 해보세요</h2>
        <p className="mt-2 text-sm text-slate-600">
          이 창은 사용법 전용입니다. WePress가 열린 원래 창에서 신문을 만들면서 이 안내서를 옆에 띄워놓으세요.
          즐겨찾기하거나 새로고침해도 같은 안내서를 볼 수 있습니다.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 space-y-2">
            <h3 className="flex items-center gap-2 font-extrabold text-indigo-950"><School size={17}/> 선생님은 이렇게 시작하세요</h3>
            <p className="text-sm text-indigo-950">{QUICK_START.teacher}</p>
            <p className="text-sm font-bold text-indigo-950">{FOLDER_RULE}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 space-y-2">
            <h3 className="flex items-center gap-2 font-extrabold text-emerald-950"><GraduationCap size={17}/> 학생은 이렇게 들어오세요</h3>
            <p className="text-sm text-emerald-950">{QUICK_START.student}</p>
          </div>
        </div>
      </div>
      <nav aria-label="도움말 목차" className="flex flex-wrap gap-2 print:hidden">
        {USER_GUIDE_SECTIONS.map((section,index)=><a key={section.id} href={'#'+section.id}
          className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-50">
          {index+1}. {section.title}
        </a>)}
      </nav>
      {USER_GUIDE_SECTIONS.map((section,index)=><section key={section.id} id={section.id}
        className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm print:shadow-none print:break-inside-avoid">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-900 text-white text-sm font-black">{index+1}</span>
          <h2 className="text-lg font-extrabold text-indigo-950">{section.title}</h2>
        </div>
        <p className="mt-3 text-sm text-slate-600">{section.intro}</p>
        <ol className="mt-4 list-decimal space-y-3 pl-5">
          {section.steps.map(step=><li key={step.label} className="text-sm leading-relaxed text-slate-700">
            <strong className="text-slate-900">{step.label}</strong> — {step.description}
          </li>)}
        </ol>
        {section.note&&<p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">{section.note}</p>}
      </section>)}
      <section className="rounded-2xl border border-amber-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <FileText size={19} className="text-amber-700"/>
          <h2 className="text-lg font-extrabold">접속하거나 저장하는 데 문제가 있나요?</h2>
        </div>
        <ul className="mt-3 list-disc space-y-3 pl-5">
          {GUIDE_TROUBLESHOOTING.map(item=><li key={item.label} className="text-sm leading-relaxed">
            <strong>{item.label}</strong> — {item.description}
          </li>)}
        </ul>
      </section>
      <p className="pb-5 text-center text-xs text-slate-500">WePress {APP_VERSION} · 새 창에서 보는 사용법</p>
    </main>
  </div>;
}
