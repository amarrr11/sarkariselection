import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { remind } from '../worker/index.js';

function setup({ lastDate = '2099-01-10', human = true, mailOk = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  const DB = {
    prepare(sql) {
      let args = [];
      const s = {
        bind(...a) { args = a; return s; },
        async first() { return db.prepare(sql).get(...args) ?? null; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
        async run() { db.prepare(sql).run(...args); },
      };
      return s;
    },
  };
  const exam = { id: 'x', name: { en: 'Exam X' }, last_date: lastDate, notice_url: 'https://e.test/n', apply_url: 'https://e.test/a' };
  const env = {
    DB, TURNSTILE_SECRET: 's', RESEND_API_KEY: 'k', MAIL_FROM: 'a@e.test', SITE_URL: 'https://site.test', HASH_SALT: 'salt',
    ASSETS: { fetch: async () => Response.json([exam]) },
  };
  const mails = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('turnstile')) return Response.json({ success: human });
    if (!mailOk) return new Response('', { status: 500 });
    mails.push(JSON.parse(init.body));
    return Response.json({});
  };
  const ask = (body = {}, ip = '1.1.1.1') => worker.fetch(new Request('https://site.test/api/interest', {
    method: 'POST', headers: { 'cf-connecting-ip': ip },
    body: JSON.stringify({ exam: 'x', email: 'A@b.test', adult: true, token: 't', ...body }),
  }), env);
  const rows = () => db.prepare('SELECT * FROM followers').all();
  const visit = (path, method = 'GET') => worker.fetch(new Request(`https://site.test/api/${path}?t=${rows()[0]?.token}`, { method }), env);
  return { env, mails, ask, rows, visit, exam, db };
}

test('opening the confirm link changes nothing until the button is pressed', async () => {
  const s = setup();
  assert.equal((await s.ask()).status, 200);
  assert.equal(s.mails.length, 1);
  await s.visit('confirm');
  assert.equal(s.rows()[0].confirmed, 0);
  await s.visit('confirm', 'POST');
  assert.equal(s.rows()[0].confirmed, 1);
  await s.visit('unsubscribe');
  assert.equal(s.rows().length, 1);
  await s.visit('unsubscribe', 'POST');
  assert.equal(s.rows().length, 0);
});

test('bad input, bots and floods are refused', async () => {
  assert.equal((await setup().ask({ email: 'nope' })).status, 400);
  assert.equal((await setup().ask({ adult: false })).status, 400);
  assert.equal((await setup({ human: false }).ask()).status, 403);
  assert.equal((await setup({ lastDate: '2000-01-01' }).ask()).status, 404);
  const s = setup();
  for (let i = 0; i < 5; i++) await s.ask();
  assert.equal(s.mails.length, 3);
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await s.ask()).status);
  assert.equal(codes.at(-1), 429);
});

test('one reminder the day before, again if the date moves, then the address is deleted', async () => {
  const s = setup({ lastDate: '2099-01-10' });
  await s.ask();
  await s.visit('confirm', 'POST');
  s.mails.length = 0;
  const at = (day) => remind(s.env, new Date(`${day}T04:00:00Z`));
  await at('2099-01-08');
  assert.equal(s.mails.length, 0);
  await at('2099-01-09');
  await at('2099-01-09');
  await at('2099-01-10');
  assert.equal(s.mails.length, 1);
  s.exam.last_date = '2099-01-20';
  await at('2099-01-19');
  assert.equal(s.mails.length, 2);
  await at('2099-01-21');
  assert.equal(s.rows().length, 0);
});

test('a failed send is tried again', async () => {
  const s = setup();
  await s.ask();
  await s.visit('confirm', 'POST');
  const working = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 500 });
  await remind(s.env, new Date('2099-01-09T04:00:00Z'));
  assert.equal(s.rows()[0].reminded_for, null);
  globalThis.fetch = working;
  s.mails.length = 0;
  await remind(s.env, new Date('2099-01-10T04:00:00Z'));
  assert.equal(s.mails.length, 1);
});

test('without keys the API says it is not switched on', async () => {
  const res = await worker.fetch(new Request('https://site.test/api/interest', { method: 'POST' }), {});
  assert.equal(res.status, 503);
});
