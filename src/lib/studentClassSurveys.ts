/** Classroom-scoped student-created surveys. No global student directory or public answer feed. */
import {
  collection,doc,getDocFromServer,onSnapshot,runTransaction,setDoc,updateDoc,serverTimestamp,
  type Unsubscribe
} from 'firebase/firestore';
import type {StudentPersonalContext} from './personalStudent';

export type SurveyAudience='NEWSPAPER'|'CLASS'|'GRADE'|'SCHOOL';
export type ClassSurveyQuestion={
  id:string;type:'SINGLE'|'MULTIPLE'|'TEXT';text:string;required:boolean;
  options:string[];maxSelect:number;allowOther?:boolean;
};
export type ClassSurvey={
  id:string;folderId:string;newspaperId:string;creatorUid:string;creatorName:string;
  title:string;active:boolean;questions:ClassSurveyQuestion[];audience?:SurveyAudience;createdAt?:unknown;closedAt?:unknown;
};
export type ClassSurveyAnswer={id:string;choice?:number;choices?:number[];text?:string;otherText?:string};
export type ClassSurveyResponse={
  id:string;answers:ClassSurveyAnswer[];answeredAt?:unknown;
};
const validId=(value:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(value);
export function classSurveyFolder(ctx:StudentPersonalContext){
  if(!ctx.classroom)throw Error('학급 대기실에서 신문사에 접속한 학생만 설문을 이용할 수 있습니다.');
  // MUST match the actual classroom route used for lobby and access docs.
  // Older routes use ‘year-g-grade-c-class’; newer ones can carry folderId.
  return ctx.classroom.folderId ||
    `${ctx.classroom.year}-g${ctx.classroom.grade}-c${ctx.classroom.classNum}`;
}
const classSurveys=(ctx:StudentPersonalContext)=>{
  const folder=classSurveyFolder(ctx);
  return collection(ctx.db,'teachers',ctx.link.teacherUid,'classLobbies',folder,'surveys');
};
const surveyRef=(ctx:StudentPersonalContext,id:string)=>{
  if(!validId(id))throw Error('설문 식별자가 올바르지 않습니다.');
  return doc(classSurveys(ctx),id);
};
const responseRef=(ctx:StudentPersonalContext,id:string)=>
  doc(surveyRef(ctx,id),'responses',ctx.uid);
export function validateClassSurvey(title:string,questions:ClassSurveyQuestion[]){
  if(typeof title!=='string'||!title.trim()||title.trim().length>100)
    throw Error('설문 제목은 1~100자로 입력해 주세요.');
  if(!Array.isArray(questions)||questions.length<1||questions.length>10)
    throw Error('질문은 1~10개로 만들어 주세요.');
  const ids=new Set<string>();
  const list=questions.map((item,index)=>{
    if(!item||!['SINGLE','MULTIPLE','TEXT'].includes(item.type)
      ||typeof item.text!=='string'||!item.text.trim()||item.text.trim().length>250)
      throw Error((index+1)+'번 질문의 형식 또는 내용이 올바르지 않습니다.');
    if(!validId(item.id)||ids.has(item.id))throw Error('중복되거나 잘못된 질문 식별자입니다.');
    ids.add(item.id);
    const options=item.type==='TEXT'?[]:(item.options||[]).map(v=>String(v).trim());
    if(item.type!=='TEXT'&&(
      options.length<2||options.length>30||options.some(v=>!v||v.length>100)
      ||new Set(options).size!==options.length))
      throw Error((index+1)+'번 질문에는 서로 다른 보기 2~30개가 필요합니다.');
    const maxSelect=item.type==='MULTIPLE'?Number(item.maxSelect):1;
    if(!Number.isInteger(maxSelect)||maxSelect<1||
       (item.type==='MULTIPLE'&&maxSelect>options.length))
      throw Error('복수 선택 가능한 개수를 확인해 주세요.');
    const allowOther=item.allowOther===true && item.type!=='TEXT';
    if(allowOther&&options[options.length-1]!=='기타 (직접 입력)')
      throw Error('기타 항목은 보기의 마지막에 배치해 주세요.');
    return {id:item.id,type:item.type,text:item.text.trim(),required:item.required!==false,
      options,maxSelect,...(allowOther?{allowOther:true}:{})} as ClassSurveyQuestion;
  });
  return {title:title.trim(),questions:list};
}
export function validateClassAnswers(
  survey:ClassSurvey,submitted:ClassSurveyAnswer[]
):ClassSurveyAnswer[]{
  if(!Array.isArray(submitted)||submitted.length>10)throw Error('응답 형식이 올바르지 않습니다.');
  const used=new Set<string>();
  const safe:ClassSurveyAnswer[]=[];
  for(const a of submitted){
    if(!a||typeof a.id!=='string'||used.has(a.id))throw Error('중복된 응답이 있습니다.');
    used.add(a.id);
    const q=survey.questions.find(question=>question.id===a.id);
    if(!q)throw Error('존재하지 않는 문항입니다.');
    if(q.type==='SINGLE'){
      if(!Number.isInteger(a.choice)||a.choice!<0||a.choice!>=q.options.length)
        throw Error('객관식 선택지를 확인해 주세요.');
      const selectedOther=q.allowOther&&a.choice===q.options.length-1;
      const otherText=String(a.otherText||'').trim();
      if(selectedOther&&(!otherText||otherText.length>200))throw Error('기타 항목의 답변을 200자 이내로 입력해 주세요.');
      safe.push({id:q.id,choice:a.choice,...(selectedOther?{otherText}:{})});
    }else if(q.type==='MULTIPLE'){
      if(!Array.isArray(a.choices)||a.choices.length<1||a.choices.length>q.maxSelect||
        new Set(a.choices).size!==a.choices.length||
        a.choices.some(v=>!Number.isInteger(v)||v<0||v>=q.options.length))
        throw Error('복수 선택 가능한 보기를 확인해 주세요.');
      const selectedOther=q.allowOther&&a.choices.includes(q.options.length-1);
      const otherText=String(a.otherText||'').trim();
      if(selectedOther&&(!otherText||otherText.length>200))throw Error('기타 항목의 답변을 200자 이내로 입력해 주세요.');
      safe.push({id:q.id,choices:[...a.choices].sort((x,y)=>x-y),...(selectedOther?{otherText}:{})});
    }else{
      const text=String(a.text||'').trim();
      if(text.length>500)throw Error('서술형 응답은 500자 이내로 입력해 주세요.');
      if(text)safe.push({id:q.id,text});
    }
  }
  if(survey.questions.some(q=>q.required&&!safe.some(a=>a.id===q.id)))
    throw Error('필수 질문에 모두 응답해 주세요.');
  return safe;
}
export function watchClassSurveys(
  ctx:StudentPersonalContext,onData:(surveys:ClassSurvey[])=>void,onError:(error:Error)=>void
):Unsubscribe{
  return onSnapshot(classSurveys(ctx),snapshot=>{
    onData(snapshot.docs.map(d=>({id:d.id,...d.data()} as ClassSurvey))
      .sort((a,b)=>String(a.title).localeCompare(String(b.title),'ko')));
  },onError);
}
export async function createClassSurvey(
  ctx:StudentPersonalContext,title:string,questions:ClassSurveyQuestion[],audience:SurveyAudience='CLASS'
):Promise<void>{
  if(!['NEWSPAPER','CLASS'].includes(audience))
    throw Error('학년·학교 전체 설문은 학교 공동 인증·접근 체계가 마련된 뒤 사용할 수 있습니다.');
  const cleaned=validateClassSurvey(title,questions);
  const folderId=classSurveyFolder(ctx);
  const myLobby=doc(ctx.db,'teachers',ctx.link.teacherUid,'classLobbies',folderId,'students',ctx.uid);
  const lobby=await getDocFromServer(myLobby);
  if(!lobby.exists()||lobby.data().status!=='APPROVED')
    throw Error('교사가 승인한 학급 학생만 설문을 만들 수 있습니다.');
  const id=doc(classSurveys(ctx)).id;
  await setDoc(surveyRef(ctx,id),{
    ...cleaned,audience,folderId,newspaperId:ctx.paperId,creatorUid:ctx.uid,
    creatorName:String(lobby.data().name||'').slice(0,40),
    active:true,createdAt:serverTimestamp()
  });
}
export async function submitClassSurvey(
  ctx:StudentPersonalContext,surveyId:string,answers:ClassSurveyAnswer[]
){
  const ref=surveyRef(ctx,surveyId),reply=responseRef(ctx,surveyId);
  await runTransaction(ctx.db,async tx=>{
    const [surveySnap,prior]=await Promise.all([tx.get(ref),tx.get(reply)]);
    if(!surveySnap.exists()||surveySnap.data().active!==true)
      throw Error('마감되었거나 찾을 수 없는 설문입니다.');
    if(prior.exists())throw Error('이미 제출한 설문에는 다시 응답할 수 없습니다.');
    const survey={id:surveyId,...surveySnap.data()} as ClassSurvey;
    if(survey.creatorUid===ctx.uid)throw Error('자신이 만든 설문에는 응답할 수 없습니다.');
    if(survey.audience==='NEWSPAPER'&&survey.newspaperId!==ctx.paperId)
      throw Error('해당 신문사 학생만 응답할 수 있는 설문입니다.');
    const safe=validateClassAnswers(survey,answers);
    tx.set(reply,{answers:safe,answeredAt:serverTimestamp()});
  });
}
export async function closeClassSurvey(ctx:StudentPersonalContext,id:string){
  const ref=surveyRef(ctx,id);
  await updateDoc(ref,{active:false,closedAt:serverTimestamp()});
}
export function watchClassSurveyReplies(
  ctx:StudentPersonalContext,id:string,
  onData:(responses:ClassSurveyResponse[])=>void,onError:(error:Error)=>void
):Unsubscribe{
  return onSnapshot(collection(surveyRef(ctx,id),'responses'),snap=>
    onData(snap.docs.map(d=>({id:d.id,...d.data()} as ClassSurveyResponse))),onError);
}
export function watchOwnSurveyReply(ctx:StudentPersonalContext,id:string,
  onData:(response:ClassSurveyResponse|null)=>void,onError:(error:Error)=>void):Unsubscribe{
  return onSnapshot(responseRef(ctx,id),snap=>onData(snap.exists()?{id:snap.id,...snap.data()} as ClassSurveyResponse:null),onError);
}
export function aggregateClassSurvey(survey:ClassSurvey,responses:ClassSurveyResponse[]){
  return survey.questions.map(q=>{
    const counts=q.options.map(()=>0);
    const otherDetails:string[]=[];
    const texts:string[]=[];
    responses.forEach(entry=>{
      const answer=entry.answers.find(x=>x.id===q.id);
      if(!answer)return;
      if(q.type==='SINGLE'&&Number.isInteger(answer.choice)&&answer.choice!>=0&&answer.choice!<counts.length)
        counts[answer.choice!]++;
      if(q.allowOther&&typeof answer.otherText==='string'&&answer.otherText.trim())
        otherDetails.push(answer.otherText.trim().slice(0,200));
      if(q.type==='MULTIPLE'&&Array.isArray(answer.choices)){
        [...new Set(answer.choices)].forEach(choice=>{
          if(Number.isInteger(choice)&&choice>=0&&choice<counts.length)counts[choice]++;
        });
      }
      if(q.type==='TEXT'&&typeof answer.text==='string'&&answer.text.trim())
        texts.push(answer.text.trim().slice(0,500));
    });
    return {question:q,counts,texts,otherDetails,total:responses.length};
  });
}
