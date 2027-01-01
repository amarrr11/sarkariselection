// Email reminders: double opt-in, one reminder before the last date, one-click unsubscribe.
import { daysLeft, todayInIndia } from '../site/static/match.js';

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
const TOKEN = /^[a-f0-9]{64}$/;

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const configured = (env) => ['DB', 'TURNSTILE_SECRET', 'RESEND_API_KEY', 'MAIL_FROM', 'SITE_URL', 'HASH_SALT'].every((k) => env[k]);

async function hash(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Adds one to a counter and says whether it is still within the limit. */
async function within(env, key, bucket, limit) {
  const row = await env.DB.prepare('INSERT INTO hits (key, bucket, n) VALUES (?, ?, 1) ON CONFLICT (key, bucket) DO UPDATE SET n = n + 1 RETURNING n')
    .bind(key, bucket).first();
  return row.n <= limit;
}

const mailAllowed = (env, now) => within(env, 'mail:all', todayInIndia(now), Number(env.MAX_MAILS_PER_DAY || 90));

async function loadExams(env) {
  const res = await env.ASSETS.fetch(new URL('/exams.json', env.SITE_URL));
  if (!res.ok) throw new Error(`exams.json: HTTP ${res.status}`);
  return new Map((await res.json()).map((e) => [e.id, e]));
}

async function send(env, to, subject, text, unsubscribeUrl) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM, to: [to], subject, text,
      headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }),
  });
  if (!res.ok) throw new Error(`email service: HTTP ${res.status}`);
}

const link = (env, path, token) => new URL(`/api/${path}?t=${token}`, env.SITE_URL).href;

async function interest(request, env, now) {
  const text = await request.text();
  if (text.length > 4000) return reply(413, { error: 'too_big' });
  let body;
  try { body = JSON.parse(text); } catch { return reply(400, { error: 'bad_request' }); }
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email) || body.adult !== true) return reply(400, { error: 'bad_request' });

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const minute = now.toISOString().slice(0, 16);
  if (!(await within(env, `ip:${await hash(env.HASH_SALT + ip)}`, minute, 10))) return reply(429, { error: 'slow_down' });

  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(body.token ?? ''), remoteip: ip }),
  });
  if (!(await check.json()).success) return reply(403, { error: 'bot_check' });

  const exam = (await loadExams(env)).get(body.exam);
  if (!exam || daysLeft(exam.last_date, todayInIndia(now)) < 0) return reply(404, { error: 'closed' });

  // The answer is the same whether or not the address is already known.
  const done = reply(200, { ok: true });
  const existing = await env.DB.prepare('SELECT token, confirmed FROM followers WHERE email = ? AND exam_id = ?').bind(email, exam.id).first();
  if (existing?.confirmed) return done;
  const perAddress = await within(env, `mail:${await hash(env.HASH_SALT + email)}`, todayInIndia(now), 3);
  if (!perAddress) return done;
  if (!(await mailAllowed(env, now))) return reply(429, { error: 'busy' });

  const token = existing?.token ?? [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!existing) {
    await env.DB.prepare('INSERT OR IGNORE INTO followers (email, exam_id, token, created_at) VALUES (?, ?, ?, ?)')
      .bind(email, exam.id, token, now.getTime()).run();
  }
  try {
    await send(env, email, `Confirm your reminder: ${exam.name.en}`,
      `You asked for a reminder about ${exam.name.en}.\nLast date to apply: ${exam.last_date}.\n\nConfirm here: ${link(env, 'confirm', token)}\n\nIf this was not you, ignore this email. Nothing more will be sent.\n\nSarkari Selection is not a government site.`,
      link(env, 'unsubscribe', token));
  } catch (error) {
    console.error(error.message);
    return reply(502, { error: 'mail_failed' });
  }
  return done;
}

// Opening a link only shows a button. Mail scanners open links, so nothing changes until the button is pressed.
const page = (heading, button) => new Response(
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Sarkari Selection</title><link rel="stylesheet" href="/style.css"><body><main class="narrow wrap" style="padding-top:60px;text-align:center"><h1 class="serif" style="font-size:38px">${esc(heading)}</h1>${button ? `<form method="post"><button class="cta">${esc(button)}</button></form>` : '<p><a href="/">Back to exams</a></p>'}</main>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' } });

async function linkPage(request, env, action) {
  const token = new URL(request.url).searchParams.get('t') || '';
  if (!TOKEN.test(token)) return page('This link is not valid.');
  if (request.method !== 'POST') {
    return action === 'confirm' ? page('Switch on your reminder', 'Yes, remind me') : page('Stop this reminder', 'Stop it');
  }
  if (action === 'unsubscribe') {
    await env.DB.prepare('DELETE FROM followers WHERE token = ?').bind(token).run();
    return page('Reminder stopped. Your email address for it is deleted.');
  }
  const row = await env.DB.prepare('UPDATE followers SET confirmed = 1 WHERE token = ? RETURNING id').bind(token).first();
  return page(row ? 'Your reminder is on.' : 'This link has expired. Please ask again from the exam page.');
}

export async function remind(env, now = new Date()) {
  const today = todayInIndia(now);
  await env.DB.prepare('DELETE FROM followers WHERE confirmed = 0 AND created_at < ?').bind(now.getTime() - 2 * 86400000).run();
  await env.DB.prepare('DELETE FROM hits WHERE bucket < ?').bind(today).run();
  const exams = await loadExams(env); // if this fails, nobody is deleted or mailed
  const { results } = await env.DB.prepare('SELECT * FROM followers WHERE confirmed = 1').all();

  for (const f of results) {
    const exam = exams.get(f.exam_id);
    if (!exam) continue;
    const left = daysLeft(exam.last_date, today);
    if (left < 0) {
      await env.DB.prepare('DELETE FROM followers WHERE id = ?').bind(f.id).run();
      continue;
    }
    // Day before the last date; the last morning only if that was missed. A moved date is reminded again.
    if (left > 1 || f.reminded_for === exam.last_date) continue;
    if (!(await mailAllowed(env, now))) { console.error('Daily email cap reached; some reminders were not sent.'); break; }
    try {
      await send(env, f.email, `${left === 0 ? 'Last day today' : 'One day left'}: ${exam.name.en}`,
        `${exam.name.en}\nLast date to apply: ${exam.last_date}.\n\nOfficial notice: ${exam.notice_url}\nApply: ${exam.apply_url}\n\nStop this reminder: ${link(env, 'unsubscribe', f.token)}\n\nSarkari Selection is not a government site.`,
        link(env, 'unsubscribe', f.token));
      await env.DB.prepare('UPDATE followers SET reminded_for = ? WHERE id = ?').bind(exam.last_date, f.id).run();
    } catch (error) {
      console.error(error.message);
    }
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!configured(env)) return reply(503, { error: 'not_switched_on' });
    if (pathname === '/api/interest' && request.method === 'POST') return interest(request, env, new Date());
    if (pathname === '/api/confirm') return linkPage(request, env, 'confirm');
    if (pathname === '/api/unsubscribe') return linkPage(request, env, 'unsubscribe');
    return reply(404, { error: 'not_found' });
  },
  async scheduled(event, env, ctx) {
    if (configured(env)) ctx.waitUntil(remind(env));
  },
};
