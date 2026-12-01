import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');

 test('role sessions are persisted independently by Supabase and legacy customer storage remains compatible', () => {
  assert.match(html, /customer:\s*createMadarAuthClient\(null,/);
  assert.match(html, /merchant:\s*createMadarAuthClient\('madar-store-auth-v1-merchant'/);
  assert.match(html, /owner:\s*createMadarAuthClient\('madar-store-auth-v1-owner'/);
  assert.match(html, /persistSession:\s*true/);
  assert.match(html, /autoRefreshToken:\s*true/);
  assert.match(html, /auth\.setSession\(\{/);
  assert.match(html, /migrateLegacyRoleSession/);
});

test('owner recovery callback is isolated from customer signup callback', () => {
  assert.match(html, /initialAuthQuery\.get\('madar_auth_role'\) === 'owner'/);
  assert.match(html, /type'\) === 'recovery'/);
  assert.match(html, /pathname \+ '\?madar_auth_role=owner'/);
  assert.doesNotMatch(html, /new URLSearchParams\(window\.location\.search\)\.has\('code'\)/);
});

test('owner switching requires server-side owner authorization and merchant role checks', () => {
  assert.match(html, /client\.rpc\('madar_is_owner'\)/);
  assert.match(html, /client\.from\('madar_merchants'\).*eq\('auth_user_id',\s*user\.id\).*eq\('status',\s*'active'\)/s);
  assert.match(html, /async function switchMadarRole\(role\)[\s\S]*?verifyMadarRoleSession\('owner',\s*roleClients\.owner\)/);
  assert.match(html, /ownerIsVerified && \(customerArea \|\| merchantArea\)/);
  assert.match(html, /madar-role-switch-button[^>]*hidden/);
  assert.match(html, /onclick="switchMadarRole\('customer'\)"/);
  assert.match(html, /onclick="switchMadarRole\('merchant'\)"/);
  assert.match(html, /onclick="switchMadarRole\('owner'\)"/);
});

test('explicit logout is local to the selected role session', () => {
  assert.doesNotMatch(html, /\.auth\.signOut\(\s*\)/);
  assert.match(html, /signOut\(\{\s*scope:\s*'local'\s*\}\)/);
  assert.match(html, /logoutMadarOwner\(\)[\s\S]*?ownerClient\.auth\.signOut\(\{\s*scope:\s*'local'\s*\}\)/);
  assert.match(html, /onclick=\"logoutMadarOwner\(\)\"/);
});

test('role picker remains hidden by default and has an accessible floating menu', () => {
  assert.match(html, /id="madar-role-switch-button"[^>]*aria-expanded="false"[^>]*hidden/);
  assert.match(html, /aria-controls="madar-role-switch-menu"/);
  assert.match(css, /\.madar-role-switcher\{position:fixed/);
  assert.match(css, /\.madar-role-switcher \[hidden\]\{display:none!important\}/);
});
