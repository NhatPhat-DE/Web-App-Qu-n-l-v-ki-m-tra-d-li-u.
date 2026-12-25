import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const asURL = source => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64')
const authURL = asURL(fs.readFileSync('src/api/auth.ts', 'utf8'))
const auth = await import(authURL)
const businessURL = asURL(fs.readFileSync('src/api/business.ts', 'utf8'))
const admin = await import(asURL(fs.readFileSync('src/api/admin.ts', 'utf8').replace("'./business'", JSON.stringify(businessURL)).replaceAll("'./auth'", JSON.stringify(authURL))))
const roles = ['admin', 'data_steward', 'data_owner', 'viewer']

test('T01: canonical role list contains exactly four supported roles', () => {
  assert.deepEqual([...auth.USER_ROLES], roles)
  for (const role of roles) assert.equal(auth.isUserRole(role), true)
  for (const role of ['data_manager', 'unknown_role', 'viewer ', '', null, undefined, 1]) {
    assert.equal(auth.isUserRole(role), false)
    assert.equal(admin.roleLabel(role), 'Vai trò không hợp lệ')
  }
  assert.deepEqual(roles.map(admin.roleLabel), ['Quản trị viên', 'Chuyên viên quản trị dữ liệu', 'Chủ sở hữu dữ liệu', 'Người xem'])
})

test('T01: client rejects retired create and update roles without sending a request', async () => {
  const original = globalThis.fetch
  let requests = 0
  globalThis.fetch = async () => { requests++; throw new Error('unexpected request') }
  const user = {username: 'retired_probe', password: 'test-only valid password', role: 'data_manager'}
  try {
    assert.notEqual(admin.validateCreate(user, user.password), '')
    await assert.rejects(admin.createUser(user, user.password), error => error.status === 422)
    await assert.rejects(admin.patchUser(1, {role: 'data_manager'}), error => error.status === 422)
    assert.equal(requests, 0)
  } finally { globalThis.fetch = original }
})

test('T01: authentication never accepts or remaps retired and unknown roles', async () => {
  const original = globalThis.fetch
  try {
    for (const role of [...roles, 'data_manager', 'unknown_role']) {
      globalThis.fetch = async () => new Response(JSON.stringify({user: {id: 1, username: 'role_probe', role}, csrf_token: 'test-only-csrf', expires_at: '2030-01-01T00:00:00Z'}), {status: 200})
      if (roles.includes(role)) {
        const result = await auth.fetchMe(new AbortController().signal)
        assert.equal(result.authenticated, true)
        assert.equal(result.user.role, role)
      } else await assert.rejects(auth.fetchMe(new AbortController().signal), error => error instanceof auth.AuthError)
    }
  } finally { globalThis.fetch = original }
})
