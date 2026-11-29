/** Compatibility shim for the retired shared D1 API.
 * The deployed classroom/student/editorial flows use personal Firebase Firestore.
 * Keep this module while legacy App.tsx paths are incrementally removed.
 * Never route student records to a developer-owned shared server.
 */
export const LIVE_API_BASE = '';
export const LIVE_API_ENABLED = false;
export async function requestWePress(_path:string, _opts:{token?:string,method?:string,body?:unknown,signal?:AbortSignal}={}):Promise<never> {
  throw Error('이전 D1 공유 서버는 사용하지 않습니다. Firebase 학급 경로를 이용해 주세요.');
}
