import { evaluate, daysLeft, todayInIndia } from './match.js';
import { datePicker } from './datepicker.js';

const root = document.body.dataset.root;
const today = todayInIndia();
const PER_PAGE = 10;

// Browser storage can be blocked; the site still works, it just forgets.
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } };

let lang = load('lang', 'en') === 'hi' ? 'hi' : 'en';
let profile = load('profile', null);
let saved = load('saved', []);
let tab = 'all', page = 1, shown = PER_PAGE;
const lastVisit = load('lastVisit', null);
save('lastVisit', today);

const [S, exams] = await Promise.all(['strings.json', 'exams.json'].map((f) => fetch(root + f).then((r) => r.json())));

const date = (iso) => new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

function t(key, vars = {}) {
  let text = S[key][lang === 'hi' ? 1 : 0];
  for (const [name, value] of Object.entries(vars)) {
    const isDate = name === 'on' || name.endsWith('_date');
    const shownValue = isDate ? date(value) : name === 'c' ? t('c_' + value) : value;
    text = text.replace(`{${name.replace(/_date$/, '')}}`, shownValue);
  }
  return text;
}

// Builds elements with textContent only, so notice text can never run as code.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

const why = ([key, vars = {}]) => t(key, vars.accepts ? { list: vars.accepts.map((q) => t('q_' + q)).join(', ') } : vars);
const name = (e) => e.name[lang];
const link = (e) => `${root}exam/${e.id}/`;

const BOOKMARK = '<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>';

function card({ e, days }) {
  const isSaved = saved.includes(e.id);
  const isNew = lastVisit && e.added_on > lastVisit;
  const button = el('button', {
      type: 'button', class: 'save', 'aria-pressed': String(isSaved), 'aria-label': `${t('savebtn')}: ${name(e)}`, 'data-id': e.id,
      onclick: () => {
        saved = isSaved ? saved.filter((id) => id !== e.id) : [...saved, e.id];
        save('saved', saved);
        renderResults();
        document.querySelector(`.save[data-id="${e.id}"]`)?.focus();
      },
    });
  button.innerHTML = BOOKMARK; // fixed text above, never notice data
  return el('div', { class: 'card' },
    el('div', { class: days <= 7 ? 'badge hot' : 'badge' }, el('b', { class: 'serif' }, String(days)), t('days')),
    el('a', { href: link(e), class: 'body' },
      isNew && el('span', { class: 'newtag' }, t('newtag')),
      el('strong', {}, name(e)),
      el('span', { class: 'hint' }, t('meta', { date_date: e.last_date, n: e.vacancies ?? '?' }))),
    button);
}

async function share(list, note) {
  const lines = list.slice(0, 5).map((x) => `• ${name(x.e)}: ${date(x.e.last_date)}`);
  if (list.length > 5) lines.push(t('sharemore', { n: list.length - 5 }));
  if (document.querySelector('.sample')) lines.unshift(t('sharesample'));
  const url = location.protocol.startsWith('http') ? `\n${new URL(root, location.href)}` : '';
  const text = `${t('sharetitle')}\n${lines.join('\n')}${url}`;
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (error) { if (error.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); note.textContent = t('copied'); } catch { note.textContent = t('copyfail'); }
}

function shareBlock(list) {
  const note = el('p', { class: 'hint center', role: 'status' }, t('sharenote'));
  return el('div', {}, el('button', { type: 'button', class: 'ghost share', onclick: () => share(list, note) }, t('share')), note);
}

function renderResults() {
  const box = document.getElementById('results');
  if (!box || !profile) return;
  const open = exams
    .filter((e) => profile.families.includes(e.family) && daysLeft(e.last_date, today) >= 0)
    .map((e) => ({ e, days: daysLeft(e.last_date, today), ...evaluate(e, profile) }))
    .sort((a, b) => a.days - b.days);
  const yes = open.filter((x) => x.status === 'yes');
  const list = tab === 'saved' ? open.filter((x) => saved.includes(x.e.id))
    : tab === 'new' ? yes.filter((x) => lastVisit && x.e.added_on > lastVisit) : yes;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  page = Math.min(page, pages);
  const wide = matchMedia('(min-width: 760px)').matches;
  const visible = wide ? list.slice((page - 1) * PER_PAGE, page * PER_PAGE) : list.slice(0, shown);
  const next = yes[0];
  const check = open.filter((x) => x.status === 'check');
  const no = open.filter((x) => x.status === 'no');
  const item = (x) => el('li', {}, el('a', { href: link(x.e) }, name(x.e)), ': ', x.reasons.map(why).join(' '));

  renderBar();
  box.replaceChildren(
    next && el('div', { class: 'night next' },
      el('span', {}, t('next')),
      next.days === 0 ? el('strong', {}, t('today')) : el('span', {}, el('b', { class: 'serif' }, String(next.days)), ' ', t('daysfor')),
      el('strong', {}, name(next.e)), el('span', {}, t('applyby', { date_date: next.e.last_date }))),
    el('div', { class: 'main' },
    el('h2', { class: 'serif' }, t('count', { n: yes.length })),
    el('div', { class: 'tabs' }, ['all', 'saved', 'new'].map((k) => el('button', {
      type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; page = 1; shown = PER_PAGE; renderResults(); },
    }, t(k)))),
    el('div', { class: 'list' }, visible.length ? visible.map(card) : el('p', { class: 'card hint' }, t(tab === 'saved' ? 'emptysaved' : 'empty'))),
    !wide && list.length > shown && el('button', { type: 'button', class: 'ghost', onclick: () => { shown += PER_PAGE; renderResults(); } }, t('showmore')),
    wide && pages > 1 && el('nav', { class: 'pages', 'aria-label': 'Pages' }, Array.from({ length: pages }, (_, i) => el('button', {
      type: 'button', 'aria-current': page === i + 1 ? 'page' : null, onclick: () => { page = i + 1; renderResults(); },
    }, String(i + 1)))),
    yes.length > 0 && shareBlock(yes)),
    check.length && el('div', { class: 'warn' }, el('strong', {}, t('check')), el('ul', {}, check.map(item))),
    no.length && el('details', { class: 'no' }, el('summary', {}, t('noteligible', { n: no.length })), el('ul', {}, no.map(item))),
  );
  box.hidden = false;
}

function renderBar() {
  const rows = [
    ['dob', date(profile.dob)], ['qual', t('q_' + profile.qual)], ['category', t('c_' + profile.category)],
    ['exams', profile.families.map((f) => t('f_' + f)).join(', ')],
  ];
  document.querySelector('#bar dl').replaceChildren(...rows.map(([k, v]) => el('div', {}, el('dt', {}, t(k)), el('dd', {}, v))));
  document.getElementById('bar').hidden = false;
}

function renderExam() {
  const main = document.querySelector('[data-exam]');
  const exam = main && exams.find((e) => e.id === main.dataset.exam);
  if (!exam) return;
  const closed = daysLeft(exam.last_date, today) < 0;
  const remindBox = document.getElementById('remind');
  if (remindBox) remindBox.hidden = closed;
  document.getElementById('actions').querySelector('.cta').hidden = closed;
  document.getElementById('closed').hidden = !closed;
  if (!profile) return;
  const r = evaluate(exam, profile);
  document.getElementById('verdict').replaceChildren(
    el('strong', { class: r.status }, t({ yes: 'canapply', check: 'mustcheck', no: 'cannot' }[r.status])),
    r.age && el('p', {}, t('yourage', { on: r.limit?.on ?? exam.age.cutoff, y: r.age.years, m: r.age.months })),
    ...r.reasons.map((reason) => el('p', {}, why(reason))));
}

const form = document.getElementById('details');
const picker = form && datePicker(form.querySelector('.datebox'), { today, lang: () => lang, t });

function readForm() {
  const f = new FormData(form);
  return {
    dob: f.get('dob'), qual: f.get('qual'), category: f.get('category'), families: f.getAll('families'),
    finalYear: f.has('finalYear'), disability: f.has('disability'), exservice: f.has('exservice'),
    marks: f.get('marks') === '' ? null : Number(f.get('marks')),
  };
}

function fillForm(p) {
  for (const input of form.elements) {
    if (!input.name) continue;
    if (input.type === 'radio') input.checked = p[input.name] === input.value;
    else if (input.name === 'families') input.checked = p.families.includes(input.value);
    else if (input.type === 'checkbox') input.checked = !!p[input.name];
    else input.value = p[input.name] ?? '';
  }
  picker.refresh();
}

function applyLanguage() {
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n, JSON.parse(node.dataset.v || '{}'));
  for (const node of document.querySelectorAll('[data-en]')) node.textContent = node.dataset[lang];
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  picker?.refresh();
  renderResults();
  renderExam();
}

const remindForm = document.getElementById('remind');
remindForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const note = document.getElementById('remindnote');
  const button = remindForm.querySelector('button');
  const data = new FormData(remindForm);
  const body = {
    exam: document.querySelector('[data-exam]').dataset.exam, email: data.get('email'),
    adult: data.has('adult'), token: data.get('cf-turnstile-response'),
  };
  if (!remindForm.checkValidity() || !body.token) { note.textContent = t('remind_bad'); return; }
  button.disabled = true;
  try {
    const res = await fetch(`${root}api/interest`, { method: 'POST', body: JSON.stringify(body) });
    note.textContent = t(res.ok ? 'remind_sent' : res.status === 503 ? 'remind_soon' : 'remind_fail');
  } catch {
    note.textContent = t('remind_fail');
  }
  button.disabled = false;
  window.turnstile?.reset();
});

for (const b of document.querySelectorAll('[data-lang]')) {
  b.addEventListener('click', () => { lang = b.dataset.lang; save('lang', lang); applyLanguage(); });
}

const hero = document.querySelector('.hero');
if (form) {
  if (profile) hero.classList.add('compact');
  document.getElementById('edit').addEventListener('click', () => { hero.classList.remove('compact'); picker.focus(); });
  if (profile) fillForm(profile);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const p = readForm();
    const bad = !p.dob || p.dob > today || !p.families.length || (p.marks != null && !(p.marks >= 0 && p.marks <= 100));
    document.getElementById('formerror').hidden = !bad;
    if (bad) return;
    profile = p; page = 1; shown = PER_PAGE;
    hero.classList.add('compact');
    save('profile', p);
    renderResults();
    document.getElementById(matchMedia('(min-width: 900px)').matches ? 'bar' : 'results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  matchMedia('(min-width: 760px)').addEventListener('change', renderResults);
}

applyLanguage();
