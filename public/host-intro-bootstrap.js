const hostIntroKey='lightsync.host-login-intro.v1';
try{
  if(new URLSearchParams(location.search).get('ui-preview')==='1'){
    sessionStorage.removeItem(hostIntroKey);
  }else if(sessionStorage.getItem(hostIntroKey)==='1'){
    sessionStorage.removeItem(hostIntroKey);
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      document.documentElement.classList.add('host-login-intro-pending');
    }
  }
}catch{}
