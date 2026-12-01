import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const js = await readFile(new URL('../owner-account.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261201080000_private_owner_profile_images.sql', import.meta.url), 'utf8');

function makeHarness({ owner = true, user = null } = {}) {
  const ids = [
    'owner-account-main-status','owner-account-profile-status','owner-account-main-name',
    'owner-account-detail-name','owner-account-main-email','owner-account-email',
    'owner-account-phone-row','owner-account-phone','owner-account-full-name',
    'owner-account-avatar-main','owner-account-avatar-main-fallback',
    'owner-account-avatar-detail','owner-account-avatar-detail-fallback',
    'owner-account-save','owner-account-avatar-upload','owner-account-avatar-file'
  ];
  const elements = new Map(ids.map(id => [id, {
    id, textContent:'', value:'', hidden:false, disabled:false, src:'', files:[],
    classList:{toggle(){}}, removeAttribute(name){ if(name==='src') this.src=''; }, click(){ this.clicked=true; }
  }]));
  let currentUser = user || {id:'owner-user-1',email:'owner@example.test',phone:'+9647700000000',phone_confirmed_at:'2026-01-01',user_metadata:{full_name:'Real Owner'}};
  const writes = [];
  const paths = [];
  const storageBucket = {
    async createSignedUrl(path){ paths.push(['signed',path]); return {data:{signedUrl:`https://private.example/${path}?signed=1`},error:null}; },
    async upload(path,file,options){ paths.push(['upload',path,file.type,options.upsert]); return {data:{path},error:null}; },
    async remove(items){ paths.push(['remove',...items]); return {data:items,error:null}; }
  };
  const client = {
    auth:{
      async getUser(){ return {data:{user:currentUser},error:null}; },
      async updateUser({data}){ writes.push(data); currentUser={...currentUser,user_metadata:{...data}}; return {data:{user:currentUser},error:null}; }
    },
    async rpc(name){ assert.equal(name,'madar_is_owner'); return {data:owner,error:null}; },
    storage:{from(name){ assert.equal(name,'madar-owner-profile-images'); return storageBucket; }}
  };
  const window = {};
  const context={
    window, roleClients:{owner:client}, document:{getElementById:id=>elements.get(id)||null},
    globalThis:{crypto:{randomUUID:()=> 'avatar-id-1'}}
  };
  runInNewContext(js,context);
  return {window,elements,writes,paths,context};
}

test('owner account shows no hard-coded sample profile, wallet, points or order totals', () => {
  const account = html.slice(html.indexOf('<div id="page-owner-account"'), html.indexOf('<div id="page-owner-account-security"'));
  assert.match(account, /owner-account-main-name/);
  assert.match(account, /owner-account-main-email/);
  assert.match(account, /owner-account-full-name/);
  assert.match(account, /uploadOwnerAvatar\(event\)/);
  assert.doesNotMatch(account, /مصطفى حسن|ahmed@example\.com|07801234567|12,500|125|48|حي الوحدة|عضو مميز|إحصائيات توضيحية/);
  assert.doesNotMatch(account, /i\.pravatar\.cc/);
});

test('profile reads the authenticated owner and only shows a confirmed phone', async () => {
  const {window,elements}=makeHarness();
  await window.loadOwnerAccountProfile();
  assert.equal(elements.get('owner-account-main-name').textContent,'Real Owner');
  assert.equal(elements.get('owner-account-main-email').textContent,'owner@example.test');
  assert.equal(elements.get('owner-account-email').textContent,'owner@example.test');
  assert.equal(elements.get('owner-account-phone-row').hidden,false);
  assert.equal(elements.get('owner-account-phone').textContent,'+9647700000000');
  assert.equal(elements.get('owner-account-main-status').hidden,true);
});

test('name changes are written to the verified owner account only', async () => {
  const {window,elements,writes}=makeHarness();
  await window.loadOwnerAccountProfile();
  elements.get('owner-account-full-name').value='Updated Owner';
  await window.saveOwnerAccountProfile({preventDefault(){}});
  assert.equal(writes.length,1);
  assert.equal(writes[0].full_name,'Updated Owner');
  assert.equal(elements.get('owner-account-main-name').textContent,'Updated Owner');
  assert.equal(elements.get('owner-account-profile-status').textContent,'حُفظ الاسم في حسابك.');
});

test('avatar upload is private, size/type checked, tied to the owner UUID and saved before success', async () => {
  const {window,elements,writes,paths}=makeHarness();
  await window.loadOwnerAccountProfile();
  const file={type:'image/png',size:1024,name:'portrait.png'};
  const input=elements.get('owner-account-avatar-file');input.files=[file];input.value='picked';
  await window.uploadOwnerAvatar({target:input});
  assert.equal(paths[0][0],'upload');
  assert.match(paths[0][1],/^owner-user-1\/avatar-id-1\.png$/);
  assert.equal(paths[0][2],'image/png');
  assert.equal(paths[0][3],false);
  assert.equal(writes[0].avatar_path,paths[0][1]);
  assert.match(elements.get('owner-account-avatar-main').src,/private\.example/);
  assert.equal(elements.get('owner-account-profile-status').textContent,'رُفعت صورة الحساب وحُفظت بشكل خاص.');
  assert.equal(input.value,'');
});

test('unauthorized sessions cannot save a profile or upload an image', async () => {
  const {window,elements,writes,paths}=makeHarness({owner:false});
  await window.loadOwnerAccountProfile();
  elements.get('owner-account-full-name').value='Not Owner';
  await window.saveOwnerAccountProfile({preventDefault(){}});
  elements.get('owner-account-avatar-file').files=[{type:'image/png',size:100}];
  await window.uploadOwnerAvatar({target:elements.get('owner-account-avatar-file')});
  assert.equal(writes.length,0);
  assert.equal(paths.filter(x=>x[0]==='upload').length,0);
  assert.match(elements.get('owner-account-profile-status').textContent,/لم يُحفظ الاسم|لم تُحفظ الصورة/);
});

test('photo storage migration uses a private, per-user bucket with restricted image types', () => {
  assert.match(migration,/madar-owner-profile-images/);
  assert.match(migration,/false\s*,\s*4194304/);
  assert.match(migration,/image\/jpeg/);
  assert.match(migration,/image\/png/);
  assert.match(migration,/image\/webp/);
  assert.equal((migration.match(/storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/g)||[]).length,5);
  assert.match(migration,/select public\.madar_is_owner\(\)/);
  assert.doesNotMatch(migration,/to public|to anon/i);
});
