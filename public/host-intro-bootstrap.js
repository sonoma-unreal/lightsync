const hostIntroKey='lightsync.host-login-intro.v1';
const hostIntroPreview=new URLSearchParams(location.search).get('ui-preview')==='1';
let hostIntroAfterLogin=false;
try{
  if(hostIntroPreview){
    sessionStorage.removeItem(hostIntroKey);
  }else{
    hostIntroAfterLogin=sessionStorage.getItem(hostIntroKey)==='1';
    sessionStorage.removeItem(hostIntroKey);
  }
}catch{}
if(!hostIntroPreview&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
  document.documentElement.classList.add('host-login-intro-pending');
  if(!hostIntroAfterLogin)document.documentElement.classList.add('host-login-intro-auto-check');
}
