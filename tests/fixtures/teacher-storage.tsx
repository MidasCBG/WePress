import React from 'react';
import {createRoot} from 'react-dom/client';
import {TeacherWorkspace} from '../../src/App';
import {saveFirebaseConnection} from '../../src/lib/firebaseProvisioning';
import '../../src/style.css';

const state=new URL(location.href).searchParams.get('state');
if(state)saveFirebaseConnection({ownerSub:'teacher',appId:'fixture',apiKey:'fixture',projectId:'demo-old',
  authDomain:'demo.invalid',createdAt:'1',status:'READY'});
const session={name:'선생님',schoolId:'demo',userId:'teacher',googleCredential:'test-only',googleEmail:'teacher@example.invalid',teacherType:'SUBJECT'};
createRoot(document.getElementById('root')!).render(<TeacherWorkspace session={session} showToast={()=>{}}/>);
