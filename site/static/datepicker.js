// Date-of-birth calendar with month and year dropdowns. The chosen date (YYYY-MM-DD) goes into a hidden input.
const FIRST_YEAR = 1950;
const pad = (n) => String(n).padStart(2, '0');

export function datePicker(box, { today, lang, t }) {
  const input = box.querySelector('input');
  const field = box.querySelector('.datefield');
  const panel = box.querySelector('.calendar');
  const [nowY] = today.split('-').map(Number);
  let year = 2002, month = 0;

  const format = (options, date) => new Intl.DateTimeFormat(lang() === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'UTC', ...options }).format(date);
  const make = (tag, attrs, text) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text != null) node.textContent = text;
    return node;
  };

  function label() {
    field.querySelector('span').textContent = input.value
      ? format({ day: 'numeric', month: 'long', year: 'numeric' }, new Date(input.value))
      : t('pickdate');
  }

  function close(focus) {
    panel.hidden = true;
    field.setAttribute('aria-expanded', 'false');
    if (focus) field.focus();
  }

  function draw() {
    const months = make('select', { 'aria-label': t('month') });
    for (let m = 0; m < 12; m++) months.append(make('option', { value: m }, format({ month: 'long' }, Date.UTC(2000, m, 1))));
    const years = make('select', { 'aria-label': t('year') });
    for (let y = nowY; y >= FIRST_YEAR; y--) years.append(make('option', { value: y }, String(y)));
    months.value = month;
    years.value = year;
    months.onchange = () => { month = Number(months.value); draw(); panel.querySelector('select').focus(); };
    years.onchange = () => { year = Number(years.value); draw(); panel.querySelectorAll('select')[1].focus(); };

    const grid = make('div', { class: 'days' });
    for (let d = 0; d < 7; d++) grid.append(make('span', { 'aria-hidden': 'true' }, format({ weekday: 'narrow' }, Date.UTC(2023, 0, 1 + d))));
    for (let i = new Date(Date.UTC(year, month, 1)).getUTCDay(); i > 0; i--) grid.append(make('i', {}));
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    for (let d = 1; d <= count; d++) {
      const iso = `${year}-${pad(month + 1)}-${pad(d)}`;
      const day = make('button', {
        type: 'button', 'data-date': iso, 'aria-pressed': String(iso === input.value),
        'aria-label': format({ day: 'numeric', month: 'long', year: 'numeric' }, new Date(iso)),
      }, String(d));
      day.disabled = iso > today;
      day.onclick = () => { input.value = iso; label(); close(true); };
      grid.append(day);
    }
    const head = make('div', { class: 'calhead' });
    head.append(months, years);
    panel.replaceChildren(head, grid);
  }

  field.onclick = () => {
    if (!panel.hidden) return close();
    if (input.value) { const [y, m] = input.value.split('-').map(Number); year = y; month = m - 1; }
    draw();
    panel.hidden = false;
    field.setAttribute('aria-expanded', 'true');
  };
  box.onkeydown = (e) => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); close(true); } };
  document.addEventListener('click', (e) => {
    // A redraw removes the clicked control from the page, which must not count as a click outside.
    if (e.target.isConnected && !box.contains(e.target)) close();
  });

  return { refresh: () => { label(); if (!panel.hidden) draw(); }, focus: () => field.focus() };
}
