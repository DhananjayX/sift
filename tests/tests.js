// Drives the real app in an iframe, the way a user would. Run with ./tests/run.sh
const TASKS = 'sift_tasks_v1', PREFS = 'sift_prefs_v1';
const log = document.getElementById('log'), frame = document.getElementById('app');
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function ok(cond, msg) { if (!cond) throw new Error(msg); }
function eq(got, want, msg = 'value') {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) throw new Error(`${msg}: expected ${w}, got ${g}`);
}
async function until(fn, msg) {
  for (let i = 0; i < 100; i++) { if (fn()) return; await sleep(20); }
  throw new Error(`Timed out: ${msg}`);
}

let win, doc;
const $ = sel => doc.querySelector(sel);
const $$ = sel => [...doc.querySelectorAll(sel)];
const stored = () => JSON.parse(localStorage.getItem(TASKS));
const task = id => stored().find(t => t.id === id);
const shown = sel => { const el = $(sel); return Boolean(el && el.getClientRects().length); };
const row = id => $(`[data-task-id="${id}"]`);
const tab = name => $(`[data-tab="${name}"]`).click();
const iso = (days = 0) => {
  const d = new Date(); d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const make = (id, extra = {}) => ({ id, title: `Task ${id}`, notes: '', due: null, time: null, priority: 'none', duration: null, repeat: null, tags: [], subtasks: [], done: false, doneAt: null, createdAt: Date.now(), ...extra });
const doneTask = (id, extra = {}) => make(id, { done: true, doneAt: Date.now(), ...extra });

async function load(tasks, view = 'now') {
  localStorage.setItem(TASKS, JSON.stringify(tasks));
  localStorage.setItem(PREFS, JSON.stringify({ view }));
  await new Promise(r => { frame.onload = r; frame.src = `../index.html?${Math.random()}`; });
  win = frame.contentWindow; doc = frame.contentDocument;
  win.addEventListener('error', e => { win.__error = e.message; });
}
function add(text) {
  const input = $('#task-input'); input.value = text;
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
  input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
}
const key = (k, extra = {}) => doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
function swipe(id, dx, { dy = 0, pointerType = 'touch', end = 'pointerup' } = {}) {
  const el = row(id).querySelector('.task-main'), box = el.getBoundingClientRect();
  const x = box.left + box.width / 2, y = box.top + 10;
  const fire = (type, cx, cy) => el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, pointerType, clientX: cx, clientY: cy }));
  fire('pointerdown', x, y);
  for (let i = 1; i <= 5; i++) fire('pointermove', x + dx * i / 5, y + dy * i / 5);
  fire(end, x + dx, y + dy);
}

// ---------- Adding tasks ----------
test('quick add reads date, time, priority, tag and duration', async () => {
  await load([]);
  add('Call Sam tmr 3pm !high #work 15m');
  const t = stored()[0];
  eq([t.title, t.due, t.time, t.priority, t.tags, t.duration], ['Call Sam', iso(1), '15:00', 'high', ['work'], 15]);
});
test('quick add reads repeats, relative dates and leaves plain text alone', async () => {
  await load([]);
  add('Stretch daily'); add('Pay rent in 3 days'); add('Read a book');
  const [book, rent, stretch] = stored();
  eq([stretch.title, stretch.repeat, stretch.due], ['Stretch', 'daily', iso()]);
  eq([rent.title, rent.due], ['Pay rent', iso(3)]);
  eq([book.title, book.due, book.priority], ['Read a book', null, 'none']);
});
test('several lines add several tasks', async () => {
  await load([]);
  add('- One\n- Two\n- Three');
  eq(stored().map(t => t.title).sort(), ['One', 'Three', 'Two']);
});
test('task text is shown as text, not HTML', async () => {
  await load([make('a', { title: '<img src=x id=bad>' })]);
  ok(!$('#bad'), 'title was inserted as HTML');
});

// ---------- Views ----------
test('tabs show the right tasks, and overdue ranks first', async () => {
  await load([make('plain'), make('late', { due: iso(-2) }), make('later', { due: iso(4) }), doneTask('old')]);
  const ids = () => $$('[data-task-id]').map(li => li.dataset.taskId);
  eq(ids(), ['late', 'plain'], 'Now');
  tab('upcoming'); eq(ids(), ['later'], 'Upcoming');
  tab('all'); eq(ids().sort(), ['late', 'later', 'plain'], 'All');
  tab('done'); eq(ids(), ['old'], 'Done');
});

// ---------- Completing with a slide ----------
test('the check circle saves at once and slides the row out', async () => {
  await load([make('a'), make('b')]);
  row('a').querySelector('.check-hit').click();
  ok(task('a').done, 'not saved immediately');
  ok(row('a')?.classList.contains('leaving'), 'row vanished without sliding');
  ok(row('a').getAnimations().length > 0, 'no animation');
  await until(() => !row('a'), 'row removed');
  ok(row('b'), 'other task disappeared');
});
test('a double tap completes only once', async () => {
  await load([make('a', { repeat: 'daily', due: iso() })]);
  const check = row('a').querySelector('.check-hit');
  check.click(); check.click();
  await until(() => !row('a'), 'row removed');
  ok(task('a').done, 'second tap reopened it');
  eq(stored().length, 2, 'task count');
});
test('two tasks completed quickly both go', async () => {
  await load([make('a'), make('b'), make('c')]);
  row('a').querySelector('.check-hit').click(); await sleep(100);
  row('b').querySelector('.check-hit').click();
  await until(() => !row('a') && !row('b'), 'rows removed');
  ok(row('c') && !task('c').done, 'third task affected');
});
test('undo during the slide brings the task back', async () => {
  await load([make('a')]);
  row('a').querySelector('.check-hit').click();
  $('#toast-undo').click();
  await sleep(900);
  ok(!task('a').done && row('a') && !row('a').classList.contains('leaving'), 'task not restored');
});

// ---------- Swipe ----------
test('swipe right completes an active task without opening it', async () => {
  await load([make('a')]);
  swipe('a', 150);
  row('a').querySelector('.task-main').click();
  ok(!shown('#detail-modal'), 'details opened');
  ok(task('a').done, 'not completed');
  await until(() => !row('a'), 'row removed');
});
test('swipe left in Done makes the task active', async () => {
  await load([doneTask('a')], 'done');
  swipe('a', -150);
  ok(!task('a').done, 'still done');
  await until(() => !row('a'), 'row removed');
  tab('now'); ok(row('a'), 'not in Now');
});
test('short, wrong-way, vertical, cancelled and mouse drags do nothing', async () => {
  await load([make('a')]);
  swipe('a', 40); swipe('a', -150); swipe('a', 30, { dy: 200 });
  swipe('a', 150, { end: 'pointercancel' }); swipe('a', 150, { pointerType: 'mouse' });
  ok(!task('a').done, 'task was completed');
  await sleep(250);
  ok(!/to-done|swiping/.test(row('a').className) && !row('a').style.transform, 'row did not settle back');
  tab('all'); await load([doneTask('b')], 'done');
  swipe('b', 150); ok(task('b').done, 'right swipe changed a done task');
});

// ---------- Done tab ----------
test('Done rows show revert and delete, and no focus', async () => {
  await load([doneTask('a'), doneTask('b')], 'done');
  ok(shown('[data-task-id="a"] .row-act[data-toggle]'), 'revert not visible on a phone-width screen');
  ok(shown('[data-task-id="a"] [data-delete]'), 'delete not visible');
  ok(!row('a').querySelector('[data-focus]'), 'focus is offered');
  row('a').querySelector('.row-act[data-toggle]').click();
  ok(!task('a').done, 'revert did not reopen');
  await until(() => !row('a'), 'row removed');
  row('b').querySelector('[data-delete]').click();
  ok(!task('b'), 'not deleted');
  $('#toast-undo').click(); ok(task('b'), 'delete not undoable');
});
test('reverting a repeating task takes back its untouched next copy', async () => {
  await load([make('a', { repeat: 'daily', due: iso() })]);
  row('a').querySelector('.check-hit').click();
  eq(stored().length, 2, 'after completing'); tab('done');
  row('a').querySelector('.row-act[data-toggle]').click();
  eq(stored().map(t => t.id), ['a'], 'after reverting');
});
test('reverting a repeating task keeps an edited next copy', async () => {
  await load([make('a', { repeat: 'daily', due: iso() })]);
  row('a').querySelector('.check-hit').click();
  const list = stored(); list.find(t => t.id !== 'a').notes = 'mine';
  await load(list, 'done');
  row('a').querySelector('.row-act[data-toggle]').click();
  eq(stored().length, 2, 'task count');
});

// ---------- Details ----------
test('details of a done task offer Undo, not Focus', async () => {
  await load([doneTask('a')], 'done');
  row('a').querySelector('.task-main').click();
  ok(shown('#detail-undo-btn'), 'no Undo'); ok(!shown('#detail-focus-btn'), 'Focus shown');
  $('#detail-undo-btn').click();
  ok(!task('a').done && !shown('#detail-modal'), 'not reopened and closed');
});
test('details of an active task offer Focus, not Undo', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-main').click();
  ok(shown('#detail-focus-btn'), 'no Focus'); ok(!shown('#detail-undo-btn'), 'Undo shown');
});
test('Save keeps everything typed, including an unadded step, and closes', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-main').click();
  $('#d-title').value = 'New title'; $('#d-tags').value = 'Home, #work'; $('#d-sub-in').value = 'First step';
  $('#detail-save-btn').click();
  const t = task('a');
  eq([t.title, t.tags, t.subtasks.map(s => s.text)], ['New title', ['home', 'work'], ['First step']]);
  ok(!shown('#detail-modal'), 'still open');
});
test('Save with an empty title keeps the old one', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-main').click();
  $('#d-title').value = ' '; $('#detail-save-btn').click();
  eq(task('a').title, 'Task a');
});

// ---------- Focus ----------
test('focus starts at once and follows the real clock', async () => {
  await load([make('a', { duration: 10 })]);
  let now = Date.now(); win.Date.now = () => now;
  $('[data-foc]').click();
  eq($('#focus-clock').textContent, '10:00'); eq($('#f-tog').textContent, 'Pause');
  now += 4 * 60000; // as if the phone slept for four minutes
  doc.dispatchEvent(new win.Event('visibilitychange'));
  eq($('#focus-clock').textContent, '06:00');
  key(' '); now += 60000; doc.dispatchEvent(new win.Event('visibilitychange'));
  eq($('#focus-clock').textContent, '06:00', 'while paused');
  key(' '); now += 60000; doc.dispatchEvent(new win.Event('visibilitychange'));
  eq($('#focus-clock').textContent, '05:00', 'after resuming');
  now += 3600000; doc.dispatchEvent(new win.Event('visibilitychange'));
  eq([$('#focus-clock').textContent, $('#f-tog').textContent], ['00:00', '5 more min']);
  $('#f-tog').click(); eq($('#focus-clock').textContent, '05:00', 'after extending');
});
test('Done in focus completes the task and returns to the list', async () => {
  await load([make('a'), make('b')]);
  $$('[data-focus]').find(b => b.dataset.focus === 'a').click();
  $('#f-done').click();
  ok(task('a').done && !task('b').done, 'wrong task completed');
  ok(!shown('#focus-overlay'), 'focus still open');
});

// ---------- Undo ----------
test('Ctrl+Z restores a completed task', async () => {
  await load([make('a')]);
  row('a').querySelector('.check-hit').click(); key('z', { ctrlKey: true });
  ok(!task('a').done, 'still done');
});

(async () => {
  // The live site shares storage with these tests, so never run there.
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) { log.textContent = 'Tests only run locally.'; log.dataset.status = 'refused'; return; }
  const saved = [TASKS, PREFS].map(k => [k, localStorage.getItem(k)]);
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); if (win.__error) throw new Error(`Uncaught: ${win.__error}`); log.textContent += `ok    ${name}\n`; }
    catch (e) { failed++; log.textContent += `FAIL  ${name}\n      ${e.message}\n`; }
  }
  frame.remove();
  for (const [k, v] of saved) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
  log.textContent += `\n${tests.length - failed} passed, ${failed} failed\n`;
  log.dataset.status = failed ? 'failed' : 'passed';
})();
