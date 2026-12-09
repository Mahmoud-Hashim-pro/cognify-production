/**
 * Verification Test Suite: API, CORS & Auth Guard Hardening
 *
 * Verifies:
 * 1. isAllowedOrigin & applyCorsHeaders (ALLOWED_ORIGINS, VERCEL_URL, dev origins, preflight OPTIONS)
 * 2. api/student/learningProfile CORS & integrity validation (preventing unearned 100% mastery spoofing)
 * 3. api/telemetry/securityAudit CORS, IP rate limiting (15 req/min), and payload size/format validation (<4KB)
 * 4. api/_lib/authGuard fail-closed behavior in production (throws without Vercel/Cloud Run fallback)
 * 5. server.ts 2MB body limit verification
 * 6. api/gemini/generateAdaptiveResponse & Stream payload validation (32k char cap & 5 attachments cap)
 */

process.env.ALLOW_TEST_AUTH = 'true';

import { isAllowedOrigin, applyCorsHeaders } from '../api/_lib/cors.js';
import { getExpectedProjectId } from '../api/_lib/authGuard.js';
import { checkDistributedRateLimit } from '../api/_lib/rateLimiter.js';
import learningProfileHandler from '../api/student/learningProfile.js';
import securityAuditHandler from '../api/telemetry/securityAudit.js';
import generateAdaptiveResponseHandler from '../api/gemini/generateAdaptiveResponse.js';
import generateAdaptiveResponseStreamHandler from '../api/gemini/generateAdaptiveResponseStream.js';
import emergencyDispatchHandler from '../api/emergency/dispatch.js';
import deleteUserHandler from '../api/admin/deleteUser.js';
import pageReaderHandler from '../api/_lib/proxy/page.js';
import fs from 'fs';
import path from 'path';

export async function runApiCorsAuthHardeningVerification(): Promise<{ passed: number; failed: number }> {
  console.log('\n====================================================================');
  console.log('🛡️ API, CORS & AUTH GUARD HARDENING VERIFICATION');
  console.log('====================================================================');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName}`);
      failed++;
    }
  }

  // --------------------------------------------------------------------------
  // Group 1: CORS & Origin Validation (api/_lib/cors.ts)
  // --------------------------------------------------------------------------
  console.log('\nGroup 1: CORS & Origin Validation (api/_lib/cors.ts)');
  {
    // Production origins are explicit configuration; no preview/default host is trusted implicitly.
    const prevCanonicalOrigin = process.env.PRODUCTION_ORIGIN;
    const prevCanonicalAllowlist = process.env.ALLOWED_ORIGINS;
    const prevCanonicalVercelUrl = process.env.VERCEL_URL;
    const prevCanonicalVercelEnv = process.env.VERCEL_ENV;
    try {
      delete process.env.PRODUCTION_ORIGIN;
      delete process.env.ALLOWED_ORIGINS;
      delete process.env.VERCEL_URL;
      process.env.VERCEL_ENV = 'production';
      assert(isAllowedOrigin('https://my-cognify-app.vercel.app') === false, 'Requires explicit production origin configuration');
      process.env.PRODUCTION_ORIGIN = 'https://my-cognify-app.vercel.app';
      assert(isAllowedOrigin('https://my-cognify-app.vercel.app') === true, 'Allows configured production origin');
    } finally {
      if (prevCanonicalOrigin !== undefined) process.env.PRODUCTION_ORIGIN = prevCanonicalOrigin;
      else delete process.env.PRODUCTION_ORIGIN;
      if (prevCanonicalAllowlist !== undefined) process.env.ALLOWED_ORIGINS = prevCanonicalAllowlist;
      else delete process.env.ALLOWED_ORIGINS;
      if (prevCanonicalVercelUrl !== undefined) process.env.VERCEL_URL = prevCanonicalVercelUrl;
      else delete process.env.VERCEL_URL;
      if (prevCanonicalVercelEnv !== undefined) process.env.VERCEL_ENV = prevCanonicalVercelEnv;
      else delete process.env.VERCEL_ENV;
    }

    // Non-production localhost / dev origins
    assert(isAllowedOrigin('http://localhost:5173') === true, 'Allows http://localhost:5173 in non-production');
    assert(isAllowedOrigin('http://localhost:3000') === true, 'Allows http://localhost:3000 in non-production');
    assert(isAllowedOrigin('http://127.0.0.1:5173') === true, 'Allows http://127.0.0.1:5173 in non-production');

    // Disallowed origins
    assert(isAllowedOrigin('https://malicious-site.com') === false, 'Rejects arbitrary malicious origin');
    assert(isAllowedOrigin('http://localhost:8080') === false, 'Rejects unauthorized port');
    assert(isAllowedOrigin(undefined) === false, 'Rejects undefined origin');
    assert(isAllowedOrigin('') === false, 'Rejects empty origin');

    // Dynamic ALLOWED_ORIGINS env variable
    const prevAllowed = process.env.ALLOWED_ORIGINS;
    try {
      process.env.ALLOWED_ORIGINS = 'https://custom-partner.edu, https://staging.cognify.internal';
      assert(isAllowedOrigin('https://custom-partner.edu') === true, 'Allows origin from ALLOWED_ORIGINS');
      assert(isAllowedOrigin('https://staging.cognify.internal') === true, 'Allows second origin from ALLOWED_ORIGINS');
    } finally {
      if (prevAllowed !== undefined) process.env.ALLOWED_ORIGINS = prevAllowed;
      else delete process.env.ALLOWED_ORIGINS;
    }

    // Dynamic VERCEL_URL env variable (with & without https://)
    const prevVercel = process.env.VERCEL_URL;
    const prevVercelEnv = process.env.VERCEL_ENV;
    try {
      process.env.VERCEL_ENV = 'preview';
      process.env.VERCEL_URL = 'preview-branch-abc.vercel.app';
      assert(isAllowedOrigin('https://preview-branch-abc.vercel.app') === true, 'Allows VERCEL_URL with prepended https:// in preview');

      process.env.VERCEL_URL = 'https://explicit-preview.vercel.app';
      assert(isAllowedOrigin('https://explicit-preview.vercel.app') === true, 'Allows explicit https:// VERCEL_URL in preview');

      process.env.VERCEL_ENV = 'production';
      assert(isAllowedOrigin('https://explicit-preview.vercel.app') === false, 'Does not trust VERCEL_URL as a production origin');
    } finally {
      if (prevVercel !== undefined) process.env.VERCEL_URL = prevVercel;
      else delete process.env.VERCEL_URL;
      if (prevVercelEnv !== undefined) process.env.VERCEL_ENV = prevVercelEnv;
      else delete process.env.VERCEL_ENV;
    }

    // In production mode, non-prod origins must NOT be allowed
    const prevNodeEnv = process.env.NODE_ENV;
    const prevProductionOrigin = process.env.PRODUCTION_ORIGIN;
    try {
      (process.env as any).NODE_ENV = 'production';
      process.env.PRODUCTION_ORIGIN = 'https://my-cognify-app.vercel.app';
      assert(isAllowedOrigin('http://localhost:5173') === false, 'Rejects localhost in production NODE_ENV');
      assert(isAllowedOrigin('https://my-cognify-app.vercel.app') === true, 'Allows configured canonical origin in production');
    } finally {
      if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
      else delete process.env.NODE_ENV;
      if (prevProductionOrigin !== undefined) process.env.PRODUCTION_ORIGIN = prevProductionOrigin;
      else delete process.env.PRODUCTION_ORIGIN;
    }

    // applyCorsHeaders behavior: Preflight OPTIONS
    const preflight = { ended: false, status: 0 };
    const preflightHeaders: Record<string, string> = {};
    const mockOptionsReq = {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173' },
    };
    const mockOptionsRes = {
      setHeader: (k: string, v: string) => { preflightHeaders[k] = v; },
      status: (code: number) => {
        preflight.status = code;
        return {
          end: () => { preflight.ended = true; },
        };
      },
    };

    const optionsAllowed = applyCorsHeaders(mockOptionsReq, mockOptionsRes);
    assert(optionsAllowed === false, 'applyCorsHeaders returns false for OPTIONS preflight');
    assert(preflight.status === 204, 'OPTIONS preflight responds with HTTP 204');
    assert(preflight.ended === true, 'OPTIONS preflight ends response cleanly');
    assert(preflightHeaders['Access-Control-Allow-Origin'] === 'http://localhost:5173', 'OPTIONS sets matched origin');
    assert(preflightHeaders['Access-Control-Allow-Methods'].includes('OPTIONS'), 'OPTIONS sets Allow-Methods');

    // applyCorsHeaders behavior: Disallowed Origin
    let blockedStatus = 0;
    let blockedBody: any = null;
    const mockDisallowedReq = {
      method: 'POST',
      headers: { origin: 'https://attacker.com' },
    };
    const mockDisallowedRes = {
      setHeader: () => {},
      status: (code: number) => {
        blockedStatus = code;
        return {
          json: (b: any) => { blockedBody = b; return b; },
          end: () => {},
        };
      },
    };
    const disallowedAllowed = applyCorsHeaders(mockDisallowedReq, mockDisallowedRes);
    assert(disallowedAllowed === false, 'applyCorsHeaders rejects disallowed origin with false');
    assert(blockedStatus === 403, 'applyCorsHeaders responds with HTTP 403 Forbidden');
    assert(blockedBody?.error?.includes('Origin not allowed'), 'applyCorsHeaders error message cites origin disallowed');

    // Wildcard origin rejection in production: ALLOWED_ORIGINS='*' must NOT permit arbitrary origin in production
    const prevNodeEnvProd = process.env.NODE_ENV;
    const prevAllowedWild = process.env.ALLOWED_ORIGINS;
    try {
      (process.env as any).NODE_ENV = 'production';
      process.env.ALLOWED_ORIGINS = '*';
      assert(isAllowedOrigin('https://arbitrary-attacker.com') === false, 'Rejects wildcard in ALLOWED_ORIGINS in production');
    } finally {
      if (prevNodeEnvProd !== undefined) process.env.NODE_ENV = prevNodeEnvProd;
      else delete process.env.NODE_ENV;
      if (prevAllowedWild !== undefined) process.env.ALLOWED_ORIGINS = prevAllowedWild;
      else delete process.env.ALLOWED_ORIGINS;
    }

    // No wildcard with credentialed requests without origin
    const credHeaders: Record<string, string> = {};
    const mockCredReq = {
      method: 'POST',
      headers: { authorization: 'Bearer token_test_123' },
    };
    const mockCredRes = {
      setHeader: (k: string, v: string) => { credHeaders[k] = v; },
    };
    applyCorsHeaders(mockCredReq, mockCredRes);
    assert(credHeaders['Access-Control-Allow-Origin'] !== '*', 'Never sets wildcard Access-Control-Allow-Origin when authorization credentials are present');
  }

  // --------------------------------------------------------------------------
  // Group 2: Student Learning Profile Integrity Validation
  // --------------------------------------------------------------------------
  console.log('\nGroup 2: Student Learning Profile Integrity Validation (api/student/learningProfile.ts)');
  {
    const makeRes = () => {
      let code = 0;
      let body: any = null;
      return {
        res: {
          setHeader: () => {},
          status: (c: number) => {
            code = c;
            return {
              json: (b: any) => { body = b; return b; },
              end: () => {},
            };
          },
        },
        getCode: () => code,
        getBody: () => body,
      };
    };

    // 1. Spoofed unearned 100% mastery without history (attempts: 0)
    const spoofReq1 = {
      method: 'POST',
      body: {
        uid: 'guest',
        studentState: {
          uid: 'guest',
          conceptMastery: {
            pointers: {
              conceptId: 'pointers',
              accuracy: 1.0, // 100% mastery
              attempts: 0,   // Zero attempts!
              correct: 0,
            },
          },
        },
      },
      headers: { 'content-type': 'application/json' },
    };
    const m1 = makeRes();
    await learningProfileHandler(spoofReq1, m1.res);
    assert(m1.getCode() === 400, 'Rejects unearned 100% mastery with 0 attempts (HTTP 400)');
    assert(m1.getBody()?.error?.includes('unearned 100% mastery without history'), 'Error message cites unearned 100% mastery without history');

    // 2. Spoofed impossible ratio (correct > attempts)
    const spoofReq2 = {
      method: 'POST',
      body: {
        uid: 'guest',
        studentState: {
          uid: 'guest',
          conceptMastery: {
            pointers: {
              conceptId: 'pointers',
              accuracy: 1.0,
              attempts: 2,
              correct: 5, // More correct than attempts!
            },
          },
        },
      },
      headers: { 'content-type': 'application/json' },
    };
    const m2 = makeRes();
    await learningProfileHandler(spoofReq2, m2.res);
    assert(m2.getCode() === 400, 'Rejects invalid history where correct > attempts (HTTP 400)');

    // 3. Legitimate earned mastery with valid history
    const validReq = {
      method: 'POST',
      body: {
        uid: 'guest',
        studentState: {
          uid: 'guest',
          conceptMastery: {
            pointers: {
              conceptId: 'pointers',
              accuracy: 1.0,
              attempts: 5,
              correct: 5, // Earned 5/5
              confidence: 0.9,
            },
          },
        },
      },
      headers: { 'content-type': 'application/json' },
    };
    const m3 = makeRes();
    await learningProfileHandler(validReq, m3.res);
    assert(m3.getCode() === 200, 'Accepts legitimate earned mastery with valid history (HTTP 200)');
    assert(m3.getBody()?.success === true, 'Legitimate profile generated successfully');

    // 4. Authorized student reading their own profile
    const ownReq = {
      method: 'GET',
      headers: { authorization: 'Bearer test_valid_token_student_samir' },
      query: { uid: 'student_samir', displayName: 'Samir' },
    };
    const mOwn = makeRes();
    await learningProfileHandler(ownReq, mOwn.res);
    assert(mOwn.getCode() === 200, 'Authorized student reads their own profile with HTTP 200');
    assert(mOwn.getBody()?.profile?.uid === 'student_samir', 'Profile UID matches verified authenticated student');

    // 5. Acting identity derived from verified token when UID omitted
    const tokenOnlyReq = {
      method: 'GET',
      headers: { authorization: 'Bearer test_valid_token_student_samir' },
      query: { displayName: 'Samir Auto' },
    };
    const mTokenOnly = makeRes();
    await learningProfileHandler(tokenOnlyReq, mTokenOnly.res);
    assert(mTokenOnly.getCode() === 200, 'Derives identity from token when UID is omitted in request (HTTP 200)');
    assert(mTokenOnly.getBody()?.profile?.uid === 'student_samir', 'Profile UID strictly derived from token');

    // 6. Authenticated student attempting BOLA/IDOR on another student
    const bolaReq = {
      method: 'GET',
      headers: { authorization: 'Bearer test_valid_token_student_samir' },
      query: { uid: 'student_layla' },
    };
    const mBola = makeRes();
    await learningProfileHandler(bolaReq, mBola.res);
    assert(mBola.getCode() === 403, 'Rejects BOLA attempt on another student profile with HTTP 403 Forbidden');
    assert(mBola.getBody()?.error?.includes('BOLA/IDOR Forbidden'), 'Error specifies BOLA/IDOR Forbidden');

    // 7. Student state identity spoofing guard
    const spoofStateReq = {
      method: 'POST',
      headers: { authorization: 'Bearer test_valid_token_student_samir' },
      body: {
        uid: 'student_samir',
        studentState: { uid: 'student_layla' },
      },
    };
    const mSpoofState = makeRes();
    await learningProfileHandler(spoofStateReq, mSpoofState.res);
    assert(mSpoofState.getCode() === 403, 'Rejects student state identity spoofing with HTTP 403');

    // 8. Authorized staff / superadmin reading student profile
    const staffReq = {
      method: 'GET',
      headers: { authorization: 'Bearer test_valid_token_superadmin_master' },
      query: { uid: 'student_layla' },
    };
    const mStaff = makeRes();
    await learningProfileHandler(staffReq, mStaff.res);
    assert(mStaff.getCode() === 200, 'Authorized staff/superadmin can access student profile (HTTP 200)');
    assert(mStaff.getBody()?.profile?.uid === 'student_layla', 'Staff retrieves requested student profile');

    // 9. Unauthenticated request in production
    const prevEnvProdAuth = process.env.NODE_ENV;
    try {
      (process.env as any).NODE_ENV = 'production';
      const unauthReq = {
        method: 'GET',
        query: { uid: 'student_samir' },
        headers: {},
      };
      const mUnauth = makeRes();
      await learningProfileHandler(unauthReq, mUnauth.res);
      assert(mUnauth.getCode() === 401, 'Unauthenticated request in production rejected with HTTP 401');
      assert(mUnauth.getBody()?.error?.includes('Authentication required'), 'HTTP 401 cites authentication required');
    } finally {
      if (prevEnvProdAuth !== undefined) process.env.NODE_ENV = prevEnvProdAuth;
      else delete process.env.NODE_ENV;
    }

    // 10. Unsupported HTTP method
    const methodReq = {
      method: 'DELETE',
      headers: {},
      query: {},
    };
    const mMethod = makeRes();
    await learningProfileHandler(methodReq, mMethod.res);
    assert(mMethod.getCode() === 405, 'Rejects unsupported HTTP method with HTTP 405 Method Not Allowed');

    // 11. Malformed JSON request body
    const malformedJsonReq = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"invalid_json: 123',
    };
    const mMalformed = makeRes();
    await learningProfileHandler(malformedJsonReq, mMalformed.res);
    assert(mMalformed.getCode() === 400, 'Rejects malformed JSON body with HTTP 400 Bad Request');

    // 12. Malformed studentState schema (primitive instead of object)
    const malformedStateReq = {
      method: 'POST',
      body: {
        uid: 'guest',
        studentState: 'not_an_object',
      },
    };
    const mMalformedState = makeRes();
    await learningProfileHandler(malformedStateReq, mMalformedState.res);
    assert(mMalformedState.getCode() === 400, 'Rejects primitive studentState with HTTP 400');

    // 13. Negative attempts / correct values rejected
    const negativeReq = {
      method: 'POST',
      body: {
        uid: 'guest',
        studentState: {
          conceptMastery: {
            variables: { attempts: -5, correct: 0, accuracy: 0 },
          },
        },
      },
    };
    const mNegative = makeRes();
    await learningProfileHandler(negativeReq, mNegative.res);
    assert(mNegative.getCode() === 400, 'Rejects negative attempts with HTTP 400');

    // 14. Production error masking: Unexpected service failure hides internal details
    try {
      (process.env as any).NODE_ENV = 'production';
      const brokenReq = {
        method: 'POST',
        body: {
          uid: 'guest',
          studentState: {
            get conceptMastery(): any {
              throw new Error('SensitiveDatabaseSecretStackInternalCrash');
            },
          },
        },
      };
      const mBroken = makeRes();
      await learningProfileHandler(brokenReq, mBroken.res);
      assert(mBroken.getCode() === 500, 'Returns HTTP 500 on internal service error in production');
      assert(!mBroken.getBody()?.error?.includes('SensitiveDatabaseSecretStackInternalCrash'), 'Production error response masks internal message and stack details');
      assert(mBroken.getBody()?.error?.includes('Failed to compute personal learning profile'), 'Production error returns safe, stable message');
    } finally {
      if (prevEnvProdAuth !== undefined) process.env.NODE_ENV = prevEnvProdAuth;
      else delete process.env.NODE_ENV;
    }
  }

  // --------------------------------------------------------------------------
  // Group 3: Telemetry Security Audit (Rate Limit & Payload Guard)
  // --------------------------------------------------------------------------
  console.log('\nGroup 3: Telemetry Security Audit (api/telemetry/securityAudit.ts)');
  {
    const makeRes = () => {
      let code = 0;
      let body: any = null;
      let headers: Record<string, string> = {};
      return {
        res: {
          setHeader: (k: string, v: string) => { headers[k] = v; },
          status: (c: number) => {
            code = c;
            return {
              json: (b: any) => { body = b; return b; },
              end: () => {},
            };
          },
        },
        getCode: () => code,
        getBody: () => body,
        getHeaders: () => headers,
      };
    };

    // 1. IP Rate Limiting: 15 requests allowed, 16th throttled with 429
    const testIp = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
    let rateLimitedOn16 = false;
    for (let i = 1; i <= 15; i++) {
      const m = makeRes();
      await securityAuditHandler({
        headers: { 'x-forwarded-for': testIp },
      }, m.res);
      assert(m.getCode() === 200, `Audit request ${i}/15 permitted within rate limit`);
    }

    const throttledM = makeRes();
    await securityAuditHandler({
      headers: { 'x-forwarded-for': testIp },
    }, throttledM.res);
    assert(throttledM.getCode() === 429, '16th audit request within 1 minute throttled with HTTP 429');
    assert(throttledM.getBody()?.error?.includes('Rate limit exceeded'), 'Error message cites rate limit exceeded');
    assert(!!throttledM.getHeaders()['Retry-After'], 'Sets Retry-After header on 429');

    // 2. Oversized payload (> 4KB) rejected with HTTP 413
    const oversizedM = makeRes();
    const largeBody = { data: 'X'.repeat(5000) };
    await securityAuditHandler({
      headers: {
        'x-forwarded-for': '127.0.0.99',
        'content-length': String(Buffer.byteLength(JSON.stringify(largeBody))),
      },
      body: largeBody,
    }, oversizedM.res);
    assert(oversizedM.getCode() === 413, 'Oversized payload (>= 4KB) rejected with HTTP 413 Payload Too Large');

    // 3. Malformed JSON payload rejected with HTTP 400
    const malformedM = makeRes();
    await securityAuditHandler({
      headers: {
        'x-forwarded-for': '127.0.0.98',
        'content-type': 'application/json',
      },
      body: '{"unclosed_json: true',
    }, malformedM.res);
    assert(malformedM.getCode() === 400, 'Malformed JSON body rejected with HTTP 400 Bad Request');

    // 4. Missing Upstash Redis in production: checkDistributedRateLimit produces misconfigured: true
    const prevEnvProdRate = process.env.NODE_ENV;
    const prevRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const prevAllowLocal = process.env.ALLOW_LOCAL_RATELIMIT_IN_PROD;
    try {
      (process.env as any).NODE_ENV = 'production';
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      delete process.env.ALLOW_LOCAL_RATELIMIT_IN_PROD;

      const misconfiguredResult = await checkDistributedRateLimit('test_prod_key', 60);
      assert(misconfiguredResult.allowed === false, 'checkDistributedRateLimit blocks when Redis is missing in production');
      assert(misconfiguredResult.misconfigured === true, 'checkDistributedRateLimit sets misconfigured: true when Redis is missing in production');

      // Endpoints return HTTP 500 (not HTTP 429) when rate limiting backend is misconfigured
      const misconfiguredRes = makeRes();
      await securityAuditHandler({
        headers: { 'x-forwarded-for': '198.51.100.222' },
      }, misconfiguredRes.res);
      assert(misconfiguredRes.getCode() === 500, 'Security audit returns HTTP 500 on missing production Redis configuration');
      assert(misconfiguredRes.getBody()?.error?.includes('Server configuration error'), 'HTTP 500 error specifies server configuration error');
      assert(!misconfiguredRes.getBody()?.error?.includes('Too many requests'), 'HTTP 500 does NOT falsely claim user rate limit exceeded');
    } finally {
      if (prevEnvProdRate !== undefined) process.env.NODE_ENV = prevEnvProdRate;
      else delete process.env.NODE_ENV;
      if (prevRedisUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl;
      else delete process.env.UPSTASH_REDIS_REST_URL;
      if (prevRedisToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevRedisToken;
      else delete process.env.UPSTASH_REDIS_REST_TOKEN;
      if (prevAllowLocal !== undefined) process.env.ALLOW_LOCAL_RATELIMIT_IN_PROD = prevAllowLocal;
      else delete process.env.ALLOW_LOCAL_RATELIMIT_IN_PROD;
    }

    // 5. Simulated Redis outage/failure: checkDistributedRateLimit produces unavailable: true and HTTP 503
    const originalFetch = globalThis.fetch;
    try {
      (process.env as any).NODE_ENV = 'production';
      process.env.UPSTASH_REDIS_REST_URL = 'https://fake-upstash-redis.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'mock_secret_token_12345';
      delete process.env.ALLOW_LOCAL_RATELIMIT_IN_PROD;

      // Mock fetch failure (simulating Redis down / network timeout)
      globalThis.fetch = async () => {
        throw new Error('Connection refused to Upstash Redis');
      };

      const outageResult = await checkDistributedRateLimit('test_outage_key', 60);
      assert(outageResult.allowed === false, 'checkDistributedRateLimit blocks on Redis outage');
      assert(outageResult.unavailable === true, 'checkDistributedRateLimit sets unavailable: true on Redis outage');

      const outageRes = makeRes();
      await securityAuditHandler({
        headers: { 'x-forwarded-for': '198.51.100.223' },
      }, outageRes.res);
      assert(outageRes.getCode() === 503, 'Security audit returns HTTP 503 on Redis outage');
      assert(outageRes.getBody()?.error?.includes('Service temporarily unavailable'), 'HTTP 503 error specifies service temporarily unavailable');
      assert(!JSON.stringify(outageRes.getBody()).includes('mock_secret_token_12345'), 'Outage response never leaks Upstash token or credentials');
    } finally {
      globalThis.fetch = originalFetch;
      if (prevEnvProdRate !== undefined) process.env.NODE_ENV = prevEnvProdRate;
      else delete process.env.NODE_ENV;
      if (prevRedisUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl;
      else delete process.env.UPSTASH_REDIS_REST_URL;
      if (prevRedisToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevRedisToken;
      else delete process.env.UPSTASH_REDIS_REST_TOKEN;
    }

    // 6. Security Invariant: vercel.json does NOT contain ALLOW_LOCAL_RATELIMIT_IN_PROD
    const vercelJsonContent = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf-8');
    assert(!vercelJsonContent.includes('ALLOW_LOCAL_RATELIMIT_IN_PROD'), 'vercel.json does NOT contain ALLOW_LOCAL_RATELIMIT_IN_PROD');
  }

  // --------------------------------------------------------------------------
  // Group 4: Auth Guard Fail-Closed in Production (api/_lib/authGuard.ts)
  // --------------------------------------------------------------------------
  console.log('\nGroup 4: Auth Guard Fail-Closed in Production (api/_lib/authGuard.ts)');
  {
    const prevEnv = process.env.NODE_ENV;
    const prevProjectId = process.env.FIREBASE_PROJECT_ID;
    const prevViteProjectId = process.env.VITE_FIREBASE_PROJECT_ID;
    const prevVercel = process.env.VERCEL;
    const prevPort = process.env.PORT;

    try {
      (process.env as any).NODE_ENV = 'production';
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.VITE_FIREBASE_PROJECT_ID;
      process.env.VERCEL = '1';
      process.env.PORT = '3000';

      let threwInProduction = false;
      let thrownMessage = '';
      try {
        getExpectedProjectId();
      } catch (err: any) {
        threwInProduction = true;
        thrownMessage = err.message;
      }

      assert(threwInProduction === true, 'getExpectedProjectId strictly throws in production when FIREBASE_PROJECT_ID is missing');
      assert(thrownMessage.includes('CRITICAL CONFIGURATION ERROR'), 'Error message cites CRITICAL CONFIGURATION ERROR (Fail-Closed)');

      // In non-production, fallback is permitted
      (process.env as any).NODE_ENV = 'development';
      const devProjectId = getExpectedProjectId();
      assert(devProjectId === 'gen-lang-client-0347404066', 'In non-production, falls back to default project ID');
    } finally {
      (process.env as any).NODE_ENV = prevEnv;
      if (prevProjectId !== undefined) process.env.FIREBASE_PROJECT_ID = prevProjectId;
      else delete process.env.FIREBASE_PROJECT_ID;
      if (prevViteProjectId !== undefined) process.env.VITE_FIREBASE_PROJECT_ID = prevViteProjectId;
      else delete process.env.VITE_FIREBASE_PROJECT_ID;
      if (prevVercel !== undefined) process.env.VERCEL = prevVercel;
      else delete process.env.VERCEL;
      if (prevPort !== undefined) process.env.PORT = prevPort;
      else delete process.env.PORT;
    }
  }

  // --------------------------------------------------------------------------
  // Group 5: Server Global Body Limit Configuration (server.ts)
  // --------------------------------------------------------------------------
  console.log('\nGroup 5: Server Global Body Limit Configuration (server.ts)');
  {
    const serverCode = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
    assert(serverCode.includes("express.json({ limit: '2mb' })"), "server.ts configures express.json({ limit: '2mb' })");
    assert(!serverCode.includes("express.json({ limit: '50mb' })"), 'server.ts eliminated 50mb body limit');
  }

  // --------------------------------------------------------------------------
  // Group 6: Gemini Endpoints Payload Caps (api/gemini/*.ts)
  // --------------------------------------------------------------------------
  console.log('\nGroup 6: Gemini Endpoints Payload Caps (32,000 chars & 5 attachments)');
  {
    const makeRes = () => {
      let code = 0;
      let body: any = null;
      return {
        res: {
          setHeader: () => {},
          status: (c: number) => {
            code = c;
            return {
              json: (b: any) => { body = b; return b; },
              end: () => {},
            };
          },
        },
        getCode: () => code,
        getBody: () => body,
      };
    };

    // 1. generateAdaptiveResponse: message > 32,000 chars
    const oversizedMessageReq = {
      method: 'POST',
      authenticatedUid: 'test_user',
      body: {
        message: 'A'.repeat(32001),
      },
      headers: { 'content-type': 'application/json' },
    };
    const mGen1 = makeRes();
    await generateAdaptiveResponseHandler(oversizedMessageReq, mGen1.res);
    assert(mGen1.getCode() === 400, 'generateAdaptiveResponse rejects message > 32,000 chars with HTTP 400');
    assert(mGen1.getBody()?.error?.includes('32,000'), 'Error message cites 32,000 character limit');

    // 2. generateAdaptiveResponse: attachments > 5
    const tooManyAttachmentsReq = {
      method: 'POST',
      authenticatedUid: 'test_user',
      body: {
        message: 'Explain this diagram',
        attachments: [1, 2, 3, 4, 5, 6].map((i) => ({ mimeType: 'image/png', data: `data_${i}` })),
      },
      headers: { 'content-type': 'application/json' },
    };
    const mGen2 = makeRes();
    await generateAdaptiveResponseHandler(tooManyAttachmentsReq, mGen2.res);
    assert(mGen2.getCode() === 400, 'generateAdaptiveResponse rejects > 5 attachments with HTTP 400');
    assert(mGen2.getBody()?.error?.includes('5 items limit'), 'Error message cites 5 attachments limit');

    // 3. generateAdaptiveResponseStream: message > 32,000 chars
    const streamOversizedReq = {
      method: 'POST',
      authenticatedUid: 'test_user',
      body: {
        message: 'B'.repeat(35000),
      },
      headers: { 'content-type': 'application/json' },
    };
    const mStream1 = makeRes();
    await generateAdaptiveResponseStreamHandler(streamOversizedReq, mStream1.res);
    assert(mStream1.getCode() === 400, 'generateAdaptiveResponseStream rejects message > 32,000 chars with HTTP 400');

    // 4. generateAdaptiveResponseStream: attachments > 5
    const streamTooManyAttachmentsReq = {
      method: 'POST',
      authenticatedUid: 'test_user',
      body: {
        message: 'Summarize attachments',
        attachments: [1, 2, 3, 4, 5, 6, 7].map((i) => ({ mimeType: 'image/png', data: `data_${i}` })),
      },
      headers: { 'content-type': 'application/json' },
    };
    const mStream2 = makeRes();
    await generateAdaptiveResponseStreamHandler(streamTooManyAttachmentsReq, mStream2.res);
    assert(mStream2.getCode() === 400, 'generateAdaptiveResponseStream rejects > 5 attachments with HTTP 400');
  }

  // --------------------------------------------------------------------------
  // Group 7: Emergency SOS Dispatch Security & Fail-Closed Guard (/api/emergency/dispatch)
  // --------------------------------------------------------------------------
  console.log('\nGroup 7: Emergency SOS Dispatch Security & Fail-Closed Guard');
  {
    const makeRes = () => {
      let code = 200;
      let body: any = null;
      return {
        res: {
          setHeader: () => {},
          status: (c: number) => {
            code = c;
            return {
              json: (b: any) => { body = b; return b; },
              end: () => {},
            };
          },
        },
        getCode: () => code,
        getBody: () => body,
      };
    };

    // 1. Rejects unauthenticated request with HTTP 401
    const unauthSosReq = {
      method: 'POST',
      body: {
        studentName: 'Test Student',
        caregiverPhone: '+201012345678',
        source: 'eye_closure',
      },
      headers: { 'content-type': 'application/json' },
    };
    const mSos1 = makeRes();
    await emergencyDispatchHandler(unauthSosReq, mSos1.res);
    assert(mSos1.getCode() === 401, 'emergencyDispatch rejects unauthenticated caller with HTTP 401');
    assert(mSos1.getBody()?.fallbackDirectCall === true, 'emergencyDispatch 401 provides fallbackDirectCall: true');

    // 2. Accepts valid Bearer token and returns fallbackDirectCall when zero notification channels are configured
    const validSosReq = {
      method: 'POST',
      body: {
        studentName: 'Test Student',
        caregiverPhone: '+201012345678',
        source: 'eye_closure',
        location: { lat: 30.0444, lng: 31.2357 },
      },
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test_valid_token_student_verified_99',
      },
    };
    const mSos2 = makeRes();
    await emergencyDispatchHandler(validSosReq, mSos2.res);
    assert(mSos2.getCode() === 200, 'emergencyDispatch processes authenticated caller with HTTP 200');
    assert(mSos2.getBody()?.fallbackDirectCall === true, 'emergencyDispatch reliably signals fallbackDirectCall: true when 0 channels delivered');
    assert(typeof mSos2.getBody()?.incidentId === 'string' && mSos2.getBody()?.incidentId.startsWith('SOS-'), 'emergencyDispatch generates valid incidentId');

    // 3. Rejects invalid phone formats (prevents SMS spamming / bombing)
    const invalidPhoneSosReq = {
      method: 'POST',
      body: {
        studentName: 'Test Student',
        caregiverPhone: 'invalid_phone_number_spam_string',
        source: 'button',
      },
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test_valid_token_student_phone_test',
      },
    };
    const mSos3 = makeRes();
    await emergencyDispatchHandler(invalidPhoneSosReq, mSos3.res);
    assert(mSos3.getBody()?.channelErrors?.some((e: string) => e.includes('Invalid caregiver phone')), 'emergencyDispatch rejects non-E.164 phone numbers');

    // 4. Rate Limiting: 5 requests/min per UID
    const spamUid = 'spam_test_uid_sos';
    let hitRateLimit = false;
    for (let i = 0; i < 7; i++) {
      const spamReq = {
        method: 'POST',
        body: { studentName: 'Spam Bot' },
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer test_valid_token_${spamUid}`,
        },
      };
      const mSpam = makeRes();
      await emergencyDispatchHandler(spamReq, mSpam.res);
      if (mSpam.getCode() === 429) {
        hitRateLimit = true;
        assert(mSpam.getBody()?.fallbackDirectCall === true, 'emergencyDispatch 429 returns fallbackDirectCall: true');
        break;
      }
    }
    assert(hitRateLimit === true, 'emergencyDispatch enforces 5 req/min sliding-window rate limit per UID');
  }

  // ====================================================================
  // Group 8: Super Admin User Deletion Security & BOLA Prevention (api/admin/deleteUser.ts)
  // ====================================================================
  console.log('\nGroup 8: Super Admin User Deletion Security & BOLA Prevention (api/admin/deleteUser.ts)');
  {
    const makeRes = () => {
      let code = 200;
      let body: any = null;
      return {
        res: {
          setHeader: () => {},
          status: (c: number) => {
            code = c;
            return {
              json: (b: any) => { body = b; return b; },
              end: () => {},
            };
          },
        },
        getCode: () => code,
        getBody: () => body,
      };
    };

    // 1. Rejects unauthenticated caller (HTTP 401)
    const unauthDelReq = {
      method: 'POST',
      body: { targetUid: 'student_999' },
      headers: { 'content-type': 'application/json' },
    };
    const mDel1 = makeRes();
    await deleteUserHandler(unauthDelReq, mDel1.res);
    assert(mDel1.getCode() === 401, 'deleteUser rejects unauthenticated caller with HTTP 401');
    assert(mDel1.getBody()?.error?.includes('Unauthorized'), 'deleteUser 401 error cites unauthorized');

    // 2. CRITICAL BOLA DEFENSE: Rejects authenticated normal student caller (HTTP 403 Forbidden)
    const studentDelReq = {
      method: 'POST',
      body: { targetUid: 'victim_student_user' },
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test_valid_token_normal_student_123',
      },
    };
    const mDel2 = makeRes();
    await deleteUserHandler(studentDelReq, mDel2.res);
    assert(mDel2.getCode() === 403, 'deleteUser strictly blocks normal student from deleting users (HTTP 403)');
    assert(mDel2.getBody()?.error?.includes('Super Admin privileges required'), 'deleteUser 403 error explicitly cites Super Admin privileges required');

    // 3. Rejects self-deletion attempt via admin endpoint (HTTP 400)
    const selfDelReq = {
      method: 'POST',
      body: { targetUid: 'superadmin_operator_1' },
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test_valid_token_superadmin_operator_1',
      },
    };
    const mDel3 = makeRes();
    await deleteUserHandler(selfDelReq, mDel3.res);
    assert(mDel3.getCode() === 400, 'deleteUser rejects self-deletion via admin endpoint with HTTP 400');
    assert(mDel3.getBody()?.error?.includes('Self-deletion'), 'deleteUser error cites self-deletion forbidden');

    // 4. Rejects deletion of protected accounts (HTTP 403)
    const protectedDelReq = {
      method: 'POST',
      body: { targetUid: 'target_protected_admin', targetEmail: 'admin@cognify.com' },
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test_valid_token_superadmin_master',
      },
    };
    const mDel4 = makeRes();
    await deleteUserHandler(protectedDelReq, mDel4.res);
    assert(mDel4.getCode() === 403, 'deleteUser rejects deletion of protected permanent super admin account (HTTP 403)');
    assert(mDel4.getBody()?.error?.includes('Protected Account'), 'deleteUser error cites Protected Account');

    // 5. Missing targetUid rejected (HTTP 400)
    const missingTargetReq = {
      method: 'POST',
      body: {},
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test_valid_token_superadmin_master',
      },
    };
    const mDel5 = makeRes();
    await deleteUserHandler(missingTargetReq, mDel5.res);
    assert(mDel5.getCode() === 400, 'deleteUser rejects missing targetUid with HTTP 400');

    // 6. Authorized Super Admin caller processes successfully (HTTP 200)
    const validSuperAdminReq = {
      method: 'POST',
      body: { targetUid: 'student_graduated_to_purge', targetEmail: 'student_old@example.com' },
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test_valid_token_superadmin_master',
      },
    };
    const mDel6 = makeRes();
    const originalFetch = globalThis.fetch;
    const previousAdminToken = process.env.FIREBASE_ADMIN_TOKEN;
    process.env.FIREBASE_ADMIN_TOKEN = 'test-admin-token';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.hostname === 'firestore.googleapis.com') {
        if (!init?.method && url.pathname.endsWith('/documents/users/student_graduated_to_purge')) {
          return new Response(null, { status: 404 });
        }
        if (init?.method === 'DELETE') {
          return new Response(null, { status: 200 });
        }
        return Response.json({ documents: [] }, { status: 200 });
      }
      if (url.hostname === 'identitytoolkit.googleapis.com') {
        return Response.json({}, { status: 200 });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    try {
      await deleteUserHandler(validSuperAdminReq, mDel6.res);
    } finally {
      globalThis.fetch = originalFetch;
      if (previousAdminToken === undefined) delete process.env.FIREBASE_ADMIN_TOKEN;
      else process.env.FIREBASE_ADMIN_TOKEN = previousAdminToken;
    }
    assert(mDel6.getCode() === 200, 'deleteUser processes authorized superadmin request with HTTP 200');
    assert(mDel6.getBody()?.success === true, 'deleteUser returns success: true for verified superadmin');
    assert(mDel6.getBody()?.operatorUid === 'superadmin_master', 'deleteUser audit manifest records operatorUid');

    // 7. Security Invariant: Ensure zero personal emails are hardcoded in deleteUser.ts
    const deleteUserCode = fs.readFileSync(path.resolve(process.cwd(), 'api/admin/deleteUser.ts'), 'utf-8');
    assert(!/esraahosni|modyhashim|alkhateeb/i.test(deleteUserCode), 'api/admin/deleteUser.ts contains ZERO hardcoded personal emails');

    // 8. Security Invariant: Ensure all Firestore calls pass Authorization headers
    assert(deleteUserCode.includes("'Authorization': `Bearer ${bearerToken}`"), 'api/admin/deleteUser.ts attaches Authorization header to Firestore REST calls');
  }

  // --------------------------------------------------------------------------
  // Group 9: Web page reader answers every request (api/_lib/proxy/page.ts)
  // --------------------------------------------------------------------------
  console.log('\nGroup 9: Web page reader answers every request (api/_lib/proxy/page.ts)');
  {
    const makeRes = () => {
      let code = 0;
      let body: any = null;
      const res = {
        setHeader: () => {},
        status: (c: number) => {
          code = c;
          return {
            json: (b: any) => { body = b; return b; },
            end: () => {},
          };
        },
        json: (b: any) => { body = b; return b; },
      };
      return { res, getCode: () => code, getBody: () => body };
    };

    // applyCorsHeaders returns TRUE when a request may proceed. Calling it the
    // other way round made the handler return before writing any response, so
    // the serverless function never answered and the reader gave up after the
    // platform's 60s timeout. Every path below must write a response.
    const noAuth = makeRes();
    await pageReaderHandler(
      { method: 'POST', headers: {}, body: { url: 'https://example.com' }, query: { action: 'page' } },
      noAuth.res,
    );
    assert(noAuth.getCode() === 401, 'page reader answers an unauthenticated request with 401 instead of returning with no response');

    const badOrigin = makeRes();
    await pageReaderHandler(
      { method: 'POST', headers: { origin: 'https://attacker.example' }, body: { url: 'https://example.com' }, query: { action: 'page' } },
      badOrigin.res,
    );
    assert(badOrigin.getCode() === 403, 'page reader rejects a foreign origin with 403');

    const preflight = makeRes();
    await pageReaderHandler({ method: 'OPTIONS', headers: {}, query: { action: 'page' } }, preflight.res);
    assert(preflight.getCode() === 204, 'page reader answers a preflight request with 204');
  }

  console.log(`\n====================================================================`);
  console.log(`Hardening Verification Complete: ${passed} passed, ${failed} failed.`);
  console.log(`====================================================================\n`);

  return { passed, failed };
}

if (import.meta.url.endsWith(process.argv[1]) || process.argv[1]?.includes('apiCorsAuthHardeningVerification')) {
  runApiCorsAuthHardeningVerification().then(({ failed }) => {
    if (failed > 0) process.exit(1);
  });
}
