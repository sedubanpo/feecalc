import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('hub verifies the requested UID before loading calculator data and clears access on logout',async t=>{
    const win=globalThis.window;
    const source=readFileSync(new URL('../auth-client.mjs',import.meta.url),'utf8')
      .replace("await import('./hub-client.mjs')","window.fixture");
    const {createStaffAuth}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
    let callbacks,observe,requests=0;
    globalThis.window={location:{href:'https://example.org/?hub_nonce=mock'},fixture:{installSso:async options=>{callbacks=options;}}};
    t.after(()=>{if(win===undefined) delete globalThis.window;else globalThis.window=win;});
    const current={uid:'staff',getIdToken:async()=>'mock'};
    const auth={currentUser:null};
    const sdk={inMemoryPersistence:'memory',browserSessionPersistence:'session',
      setPersistence:async(_auth,mode)=>assert.equal(mode,'memory'),
      onAuthStateChanged(_auth,handler){observe=handler;},
      async signInWithCustomToken(){auth.currentUser=current;await observe(current);return {user:current};},
      async signOut(){auth.currentUser=null;await observe(null);}
    };
    const controller=await createStaffAuth(auth,sdk,()=>{},async()=>{requests++;return new Response(JSON.stringify({data:{uid:current.uid}}));});
    await assert.rejects(callbacks.signIn('mock','previous'),/mismatch/);
    assert.equal(requests,0);
    await callbacks.signIn('mock','staff');
    assert.equal(controller.gateway.actor.uid,'staff');
    assert.equal(requests,1);
    await callbacks.signOut();
    assert.equal(controller.gateway.actor,null);
});
