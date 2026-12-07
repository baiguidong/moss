import assert from 'node:assert/strict'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'

export async function authorizationCode(base,password,client) {
  const redirect = client === 'moss-desktop' ? 'http://127.0.0.1:54321/callback' : 'https://web.example.test/callback'
  const verifier = randomBytes(48).toString('base64url')
  const state = randomBytes(32).toString('base64url')
  const query = new URLSearchParams({client_id:client, scope:'openid profile', state, response_type:'code',
    redirect_uri:redirect, code_challenge_method:'S256', code_challenge:createHash('sha256').update(verifier).digest('base64url')})
  const started = await fetch(base+'/oidc/authorize?'+query,{redirect:'manual'})
  assert.equal(started.status,303)
  const path = new URL(started.headers.get('location')).pathname
  const page = await fetch(base+path)
  assert.equal(page.status,200)
  assert.match(await page.text(),/name="transaction_id"/)
  const login = await fetch(base+'/api/v1/auth/oauth/authorize',{method:'POST',body:new URLSearchParams({
    transaction_id:path.split('/').at(-1),login_identifier:'admin',password,action:'authorize',
  }),redirect:'manual'})
  assert.equal(login.status,303)
  const callback = new URL(login.headers.get('location'))
  assert.equal(callback.searchParams.get('state'),state)
  return new URLSearchParams({client_id:client, grant_type:'authorization_code', code:callback.searchParams.get('code'),
    code_verifier:verifier,redirect_uri:redirect})
}
export async function exchange(base,form,secret) {
  if (secret) form.set('client_secret',secret)
  const res = await fetch(base+'/oidc/token',{method:'POST',body:form})
  assert.equal(res.status,200)
  const session = await res.json()
  const [header,claims,sig] = session.id_token.split('.')
  const kid = JSON.parse(Buffer.from(header,'base64url')).kid
  const {keys} = await (await fetch(base+'/oidc/jwks.json')).json()
  const jwk = keys.find(key=>key.kid===kid)
  assert.ok(jwk)
  assert.ok(verify('RSA-SHA256',Buffer.from(header+'.'+claims),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(sig,'base64url')))
  const decoded = JSON.parse(Buffer.from(claims,'base64url'))
  assert.equal(decoded.aud,form.get('client_id'))
  const info = await fetch(base+'/oidc/userinfo',{headers:{authorization:'Bearer '+session.access_token}})
  assert.equal(info.status,200)
  assert.equal((await info.json()).sub,decoded.sub)
  return session
}
