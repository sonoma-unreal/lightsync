import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source=readFileSync(new URL('../public/host-intro-bootstrap.js',import.meta.url),'utf8');
const operatorSource=readFileSync(new URL('../public/operator.js',import.meta.url),'utf8');
const introKey='lightsync.host-login-intro.v1';

function runBootstrap({search='',loginPending=false,reducedMotion=false}={}){
  const classes=new Set(),storage=new Map();
  if(loginPending)storage.set(introKey,'1');
  runInNewContext(source,{
    URLSearchParams,
    location:{search},
    sessionStorage:{
      getItem:key=>storage.get(key)||null,
      removeItem:key=>storage.delete(key),
    },
    window:{matchMedia:()=>({matches:reducedMotion})},
    document:{documentElement:{classList:{add:(...names)=>names.forEach(name=>classes.add(name))}}},
  });
  return {classes,loginPending:storage.has(introKey)};
}

test('automatic host checks defer the intro until a verified session is found',()=>{
  const result=runBootstrap();
  assert.ok(result.classes.has('host-login-intro-pending'));
  assert.ok(result.classes.has('host-login-intro-auto-check'));
});

test('successful login keeps the intro gated on server account confirmation',()=>{
  const result=runBootstrap({loginPending:true});
  assert.ok(result.classes.has('host-login-intro-pending'));
  assert.ok(!result.classes.has('host-login-intro-auto-check'));
  assert.equal(result.loginPending,false);
});

test('automatic sign-ins start during account confirmation while new logins wait for it',()=>{
  const refreshStart=operatorSource.indexOf('async function refreshAccount(){');
  const sessionCheck=operatorSource.indexOf('const auth=await readVerifiedAuth(authClient);',refreshStart);
  const automaticStart=operatorSource.indexOf("if(document.documentElement.classList.contains('host-login-intro-auto-check'))startHostLoginIntro();",sessionCheck);
  const accountCheck=operatorSource.indexOf("fetch('/api/auth/me'",automaticStart);
  const confirmedStart=operatorSource.indexOf('if(rendered)startHostLoginIntro();',accountCheck);
  assert.ok(refreshStart>=0&&sessionCheck>refreshStart&&automaticStart>sessionCheck);
  assert.ok(accountCheck>automaticStart&&confirmedStart>accountCheck);
});

test('local preview and reduced motion suppress the intro',()=>{
  const preview=runBootstrap({search:'?ui-preview=1',loginPending:true});
  const reduced=runBootstrap({loginPending:true,reducedMotion:true});
  assert.equal(preview.classes.size,0);
  assert.equal(reduced.classes.size,0);
  assert.equal(preview.loginPending,false);
  assert.equal(reduced.loginPending,false);
});
