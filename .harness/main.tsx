import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
const q=new URLSearchParams(location.search);
if(q.get('rtl')){document.documentElement.dir='rtl';document.documentElement.lang='ar'}
if(q.get('theme')==='dark') document.documentElement.classList.add('dark'); else document.documentElement.classList.remove('dark');
const profile:any={uid:new URLSearchParams(location.search).get('uid')||'u1',email:'esraahosni8@gmail.com',name:'Esraa Hosni',language:q.get('lang')||'English',accountPath:'Special Needs',accessibilityMode:'Visual',points:10,level:'Intermediate',age:21,mediaConsent:{granted:true,version:'2026-11-27',consentedAt:'2026-11-30'}};
(async()=>{
  const view=q.get('view')||'admin';
  const el=document.getElementById('root')!;
  if(view==='vision'){
    const M=(await import('../src/components/VisionCompanionView')).default as any;
    createRoot(el).render(<div style={{height:'100vh',display:'flex'}}><M profile={profile} setProfile={()=>{}} onNavigateBack={()=>{}} initialTool={q.get('tool')||'scene'} onToolChange={()=>{}}/></div>);
  } else if(view==='sec'){
    const M=(await import('../src/components/admin/AdminSecurityTab')).default as any;
    const now=Date.now(); const mk=(i:number,ip:string,ty:string,dt:number)=>({id:'a'+i,uid:'u'+i,email:'t'+i+'@example.test',name:'T'+i,role:'user',ip,eventType:ty,details:'',userAgent:'x',path:'/',timestamp:new Date(now-dt).toISOString(),timestampMs:now-dt});
    const rec=q.get('empty')?[]:[mk(1,'10.0.0.1','devtools_opened',1000),mk(2,'10.0.0.1','devtools_inspect_shortcut',60000),mk(3,'10.0.0.1','contextmenu_inspect',120000),mk(4,'10.0.0.2','devtools_opened',9e6)];
    const dark=q.get('theme')==='dark';
    createRoot(el).render(<div className={dark?'admin-dark':'admin-light'} style={{minHeight:'100vh',padding:16}}><M securityAudits={rec} isInspectOwner={true} auditLimit={50} setAuditLimit={()=>{}} onClearAllAudits={async()=>{}} isClearingAudits={false} copyToClipboard={async()=>{}}/></div>);
  } else if(view==='sidebar'){
    const M=(await import('../src/components/Sidebar')).default as any;
    (window as any).__log=[];
    const log=(k:string)=>(...a:any[])=>{(window as any).__log.push(k+':'+JSON.stringify(a[0]))};
    createRoot(el).render(<div style={{height:'100vh',display:'flex',width:300}}><M profile={profile} setProfile={()=>{}} currentView={q.get('cv')||'disability'} setCurrentView={log('view')} activeDisabilityTab="hub" onSelectDisabilityTab={log('tab')} currentSection={null} onSelectSection={log('section')} isDarkMode={q.get('theme')==='dark'} toggleTheme={()=>{}} onClose={()=>{}} onLogout={()=>{}}/></div>);
  } else if(view==='settings'){
    const M=(await import('../src/components/StudentSettingsView')).default as any;
    createRoot(el).render(<div className={q.get('theme')==='dark'?'':'tool-light'} style={{minHeight:'100vh'}}><M profile={profile} setProfile={()=>{}} onNavigateBack={()=>{}} onNavigate={()=>{}} isDarkMode={q.get('theme')==='dark'} toggleTheme={()=>{}} initialTab={q.get('tab')||'voice'}/></div>);
  } else if(view==='chat'){
    const M=(await import('../src/components/ChatInterface')).default as any;
    createRoot(el).render(<div style={{height:'100vh',display:'flex'}}><M profile={profile} onQuestionEvaluated={()=>{}} onMenuClick={()=>{}} onNavigateBack={()=>{}}/></div>);
  } else if(view==='header'){
    const M=(await import('../src/components/GlobalHeader')).GlobalHeader as any;
    createRoot(el).render(<div style={{minHeight:'100vh'}}><M profile={profile} currentView="disability" isDarkMode={false} toggleTheme={()=>{}} setProfile={()=>{}} onNavigate={()=>{}} onLogout={()=>{}} onMenuClick={()=>{}}/><div style={{padding:16}}><p style={{fontSize:13}}>محتوى الصفحة تحت الهيدر</p></div></div>);
  } else if(view==='profile'){
    const M=(await import('../src/components/ProfilePage')).default as any;
    const dark=q.get('theme')==='dark';
    createRoot(el).render(<div className={dark?'':'tool-light bg-[#F5F9FD]'} style={{minHeight:'100vh',display:'flex'}}><M profile={profile} setProfile={()=>{}} onMenuClick={()=>{}} onNavigateBack={()=>{}} onNavigate={()=>{}} isDarkMode={dark}/></div>);
  } else if(view==='app'){
    const name=q.get('c')||'communication';
    const dark=q.get('theme')==='dark';
    const load:Record<string,()=>Promise<any>>={
      communication:()=>import('../src/components/AccessibleCommunicateWorkspaceView'),
      productivity:()=>import('../src/components/AccessibleProductivityWorkspaceView'),
      mobility:()=>import('../src/components/AccessibleMobilityWorkspaceView'),
      audiodoc:()=>import('../src/components/AudioDocumentIntelligenceView'),
      toolkit:()=>import('../src/components/UnifiedAccessibilityToolkitView'),
      bookstudio:()=>import('../src/components/AccessibleBookStudioView'),
      support:()=>import('../src/components/SupportCenter'),
      knownpeople:()=>import('../src/components/KnownPeopleView'),
      dailyaids:()=>import('../src/components/DailyAidsView'),
      french:()=>import('../src/components/FrenchTravelVoiceAssistant'),
      privacy:()=>import('../src/components/PrivacySecurityCenter'),
      org:()=>import('../src/components/OrgDashboard'),
    };
    const M=((await load[name]()) as any).default;
    const prof=name==='org'?{...profile,organization:'Cairo University',isOrgManager:true}:profile;
    createRoot(el).render(<div style={{height:'100vh',display:'flex'}}><M profile={prof} currentStudent={undefined} isArabic={false} onMenuClick={()=>{}} onNavigateBack={()=>{}} onOpenBookStudio={()=>{}} isDarkMode={dark}/></div>);
  } else if(view==='dis'){
    const M=(await import('../src/components/DisabilityModeView')).default as any;
    const dark=q.get('theme')==='dark';
    createRoot(el).render(<div style={{height:'100vh',display:'flex'}}><M profile={profile} setProfile={()=>{}} onMenuClick={()=>{}} onNavigate={()=>{}} currentTab={q.get('tab')||'vision'} onTabChange={()=>{}} initialSection={q.get('section')||undefined} isDarkMode={dark} toggleTheme={()=>{}} onLogout={()=>{}}/></div>);
  } else {
    const M=(await import('../src/components/AdminDashboard')).default as any;
    createRoot(el).render(<div style={{height:'100vh',display:'flex'}}><M profile={{...profile,isSuperAdmin:true}} onMenuClick={()=>{}} onNavigateBack={()=>{}}/></div>);
  }
})();
