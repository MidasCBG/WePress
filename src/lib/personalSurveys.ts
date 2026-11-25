/**
 * Teacher-managed multiple choice surveys per personal newspaper.
 * Responses are anonymous Firebase UIDs, one document per authenticated
 * participant, with no displayed student identity in aggregates.
 */
import {
  collection, doc, getDoc, getDocs, runTransaction, serverTimestamp,
} from 'firebase/firestore';
import type {TeacherFirestore} from './personalFirestore';
import type {StudentPersonalContext} from './personalStudent';

export type PersonalSurvey={
  id:string;question:string;options:string[];active:boolean;
};
export type SurveyResult=PersonalSurvey&{counts:number[];total:number};

function surveyPath(uid:string,paperId:string){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(paperId))throw Error('신문사 식별자가 올바르지 않습니다.');
  return ['teachers',uid,'newspapers',paperId,'surveys'] as const;
}

export function validateSurvey(question:string,options:string[]):{question:string;options:string[]}{
  const q=question?.trim();
  if(!q||q.length>200)throw Error('설문 문항은 1~200자로 입력해 주세요.');
  if(!Array.isArray(options)||options.length<2||options.length>6)
    throw Error('선택지는 2~6개로 구성해야 합니다.');
  const sanitized=options.map(option=>option?.trim());
  if(sanitized.some(option=>!option||option.length>100)||
     new Set(sanitized).size!==sanitized.length)
    throw Error('선택지는 서로 다른 1~100자 문장이어야 합니다.');
  return {question:q,options:sanitized};
}

export async function createPersonalSurvey(
  ctx:TeacherFirestore,paperId:string,question:string,options:string[]
):Promise<string>{
  const input=validateSurvey(question,options);
  const paperRef=doc(ctx.db,'teachers',ctx.uid,'newspapers',paperId);
  const record=doc(collection(ctx.db,...surveyPath(ctx.uid,paperId)));
  await runTransaction(ctx.db,async tx=>{
    const paper=await tx.get(paperRef);
    if(!paper.exists()||paper.data().status==='PUBLISHED')
      throw Error('신문사가 없거나 이미 발간됐습니다.');
    tx.set(record,{...input,active:true,createdAt:serverTimestamp()});
  });
  return record.id;
}

export async function setSurveyActive(
  ctx:TeacherFirestore,paperId:string,surveyId:string,active:boolean
):Promise<void>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(surveyId))throw Error('설문 식별자가 올바르지 않습니다.');
  const surveyRef=doc(ctx.db,...surveyPath(ctx.uid,paperId),surveyId);
  await runTransaction(ctx.db,async tx=>{
    const survey=await tx.get(surveyRef);
    if(!survey.exists())throw Error('설문을 찾지 못했습니다.');
    tx.update(surveyRef,{active,updatedAt:serverTimestamp()});
  });
}

export async function listPersonalSurveys(
  ctx:StudentPersonalContext|TeacherFirestore,paperId?:string
):Promise<PersonalSurvey[]>{
  const uid='link' in ctx?ctx.link.teacherUid:ctx.uid;
  const id=paperId||('paperId' in ctx?ctx.paperId:undefined);
  if(!id)throw Error('신문사 정보가 없습니다.');
  const result=await getDocs(collection(ctx.db,...surveyPath(uid,id)));
  return result.docs.map(item=>({id:item.id,...item.data()} as PersonalSurvey));
}

export async function getMySurveyAnswer(
  ctx:StudentPersonalContext,surveyId:string
):Promise<number|null>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(surveyId))throw Error('설문 식별자가 올바르지 않습니다.');
  const result=await getDoc(doc(ctx.db,...surveyPath(ctx.link.teacherUid,ctx.paperId),
    surveyId,'responses',ctx.uid));
  return result.exists()&&Number.isInteger(result.data().choice)?result.data().choice:null;
}

export async function submitMySurveyAnswer(
  ctx:StudentPersonalContext,surveyId:string,choice:number
):Promise<void>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(surveyId))throw Error('설문 식별자가 올바르지 않습니다.');
  if(!Number.isInteger(choice)||choice<0||choice>5)throw Error('선택한 응답이 올바르지 않습니다.');
  const surveyRef=doc(ctx.db,...surveyPath(ctx.link.teacherUid,ctx.paperId),surveyId);
  const answerRef=doc(ctx.db,...surveyPath(ctx.link.teacherUid,ctx.paperId),
    surveyId,'responses',ctx.uid);
  await runTransaction(ctx.db,async tx=>{
    const survey=await tx.get(surveyRef);
    const existing=await tx.get(answerRef);
    if(!survey.exists()||survey.data().active!==true)
      throw Error('종료된 설문이거나 존재하지 않습니다.');
    if(choice>=survey.data().options.length)throw Error('선택지 범위를 벗어났습니다.');
    if(existing.exists())throw Error('이미 참여한 설문입니다. 응답은 변경할 수 없습니다.');
    tx.set(answerRef,{choice,answeredAt:serverTimestamp()});
  });
}

export async function listTeacherSurveyResults(
  ctx:TeacherFirestore,paperId:string
):Promise<SurveyResult[]>{
  const surveys=await listPersonalSurveys(ctx,paperId);
  return Promise.all(surveys.map(async survey=>{
    const records=await getDocs(collection(ctx.db,...surveyPath(ctx.uid,paperId),
      survey.id,'responses'));
    const counts=survey.options.map(()=>0);
    for(const response of records.docs){
      const n=response.data().choice;
      if(Number.isInteger(n)&&n>=0&&n<counts.length)counts[n]+=1;
    }
    return {...survey,counts,total:counts.reduce((a,b)=>a+b,0)};
  }));
}
