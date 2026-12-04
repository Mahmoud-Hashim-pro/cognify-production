const users = [
  {uid:'u1',email:'esraahosni8@gmail.com',name:'Esraa Hosni',accountPath:'Special Needs',lastActiveDate:new Date().toISOString(),points:120},
  {uid:'u2',email:'modyhashim2006@gmail.com',name:'Mahmoud Hashim',accountPath:'Normal',lastActiveDate:'2026-11-29T10:00:00Z'},
  {uid:'u3',email:'pro.mahmoud.h@gmail.com',name:'Mahmoud H',accountPath:'Normal'},
  {uid:'u4',email:'its.alkhateeb@gmail.com',name:'Alkhateeb',accountPath:'Normal',isSuperAdmin:true},
  {uid:'u5',email:'student1@gmail.com',name:'Student One',accountPath:'Special Needs',disabilityType:'Visual'},
  {uid:'u6',email:'student2@gmail.com',name:'Student Two',accountPath:'Normal'},
  {uid:'u7',email:'grad1@gmail.com',name:'Grad One',accountPath:'Graduation Project'},
  {uid:'u8',email:'averyveryverylongemailaddressforoverflowtesting.longname@example-long-domain.com',name:'A Very Long Name Indeed For Testing Wrapping',accountPath:'Normal'},
];
export const collection=(..._a:any[])=>({});
export const query=(..._a:any[])=>({});
export const limit=(..._a:any[])=>({});
export const doc=(..._a:any[])=>({});
export const orderBy=(..._a:any[])=>({});
export const where=(..._a:any[])=>({});
export const onSnapshot=(_q:any,cb:any)=>{ setTimeout(()=>cb({forEach:(f:any)=>users.forEach(u=>{const {uid,...d}=u as any;f({id:uid,data:()=>d,ref:{}})}),docs:[],size:users.length,empty:false}),50); return ()=>{}; };
export const getDocs=async()=>({docs:[],forEach:()=>{},size:0,empty:true});
export const getDoc=async()=>({exists:()=>false,data:()=>({})});
export const updateDoc=async()=>{ (window as any).__writes=((window as any).__writes||0)+1; };
export const deleteDoc=async()=>{ (window as any).__writes=((window as any).__writes||0)+1; };
export const setDoc=updateDoc; export const addDoc=updateDoc;
export const serverTimestamp=()=>new Date();
export const Timestamp={now:()=>new Date(),fromDate:(d:any)=>d};
export const writeBatch=()=>({set(){},update(){},delete(){},commit:async()=>{}});
export const deleteField=()=>null; export const arrayUnion=(...a:any[])=>a; export const arrayRemove=(...a:any[])=>a; export const increment=(n:number)=>n;
export const initializeFirestore=()=>({}); export const getFirestore=()=>({}); export const persistentLocalCache=()=>({}); export const persistentMultipleTabManager=()=>({}); export const memoryLocalCache=()=>({});
export const runTransaction=async()=>{}; export const collectionGroup=(..._a:any[])=>({}); export const startAfter=(..._a:any[])=>({}); export const onSnapshotsInSync=()=>()=>{};
