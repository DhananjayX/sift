// Drives the real app in an iframe, the way a user would. Run with ./tests/run.sh
const TASKS = 'sift_tasks_v1', PREFS = 'sift_prefs_v1', GOALS = 'sift_goals_v1', PROFILES = 'sift_profiles_v1';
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
const make = (id, extra = {}) => ({ id, title: `Task ${id}`, notes: '', due: null, time: null, priority: 'none', duration: null, repeat: null, tags: [], subtasks: [], status: 'active', closedAt: null, createdAt: Date.now(), ...(extra.repeat && { seriesId: 's' }), ...extra });
const closedTask = (id, status, extra = {}) => make(id, { status, closedAt: Date.now(), day: extra.due || iso(), ...extra });
const doneTask = (id, extra) => closedTask(id, 'done', extra);
const missedTask = (id, extra) => closedTask(id, 'missed', extra);
const isDone = id => task(id).status === 'done', isActive = id => task(id).status === 'active';

const siftKeys = () => Object.keys(localStorage).filter(k => k.startsWith('sift_'));
async function load(tasks, view = 'now', goals = []) {
  siftKeys().forEach(k => localStorage.removeItem(k));
  localStorage.setItem(GOALS, JSON.stringify(goals));
  localStorage.setItem(TASKS, JSON.stringify(tasks));
  localStorage.setItem(PREFS, JSON.stringify({ view }));
  await new Promise(r => { frame.onload = r; frame.src = `../index.html?${Math.random()}`; });
  win = frame.contentWindow; doc = frame.contentDocument;
  win.addEventListener('error', e => { win.__error = e.message; });
}
function fakeClock() { let now = Date.now(); win.Date.now = () => now; return { add: ms => { now += ms; } }; }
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
  add('Call Sam tmr 3pm !urgent #work 15m');
  const t = stored()[0];
  eq([t.title, t.due, t.time, t.priority, t.tags, t.duration], ['Call Sam', iso(1), '15:00', 'high', ['work'], 15]);
});
test('quick add reads repeats, relative dates and leaves plain text alone', async () => {
  await load([]);
  add('Stretch daily'); add('Pay rent in 3 days'); add('Read a book');
  const [book, rent, stretch] = stored();
  eq([stretch.title, stretch.repeat, stretch.due], ['Stretch', 'daily', iso()]);
  eq([rent.title, rent.due], ['Pay rent', iso(3)]);
  eq([book.title, book.due, book.priority], ['Read a book', iso(), 'none']);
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
  tab('history'); eq(ids(), ['old'], 'History');
});

test('Upcoming rows show the time but not the day again', async () => {
  await load([make('a', { due: iso(1), time: '15:00' }), make('b', { due: iso(1) })], 'upcoming');
  ok($('.group-head').textContent.includes('Tomorrow'), 'no heading');
  eq(row('a').querySelector('.task-meta').textContent.trim(), '3 PM'); ok(!row('b').querySelector('.task-meta'), 'day repeated');
});
test('someone who last used the All tab lands on Now', async () => {
  await load([make('a')], 'all');
  ok($('[data-tab="now"]').classList.contains('active') && row('a') && !$('[data-tab="all"]'), 'not on Now');
});
test('the add box has no scrollbar until the text is very long', async () => {
  await load([]);
  const box = $('#task-input'), type = v => { box.value = v; box.dispatchEvent(new win.Event('input')); return win.getComputedStyle(box).overflowY; };
  frame.style.width = '340px';
  ok(win.getComputedStyle(box).overflowY === 'hidden' && box.scrollHeight <= box.clientHeight, 'hint does not fit');
  const few = type('one\ntwo\nthree'), many = type('line\n'.repeat(30)); frame.style.width = '';
  eq([few, many], ['hidden', 'auto']);
});

// ---------- Completing with a slide ----------
test('the circle saves at once, and the row counts down before sliding out', async () => {
  await load([make('a'), make('b')]); const clock = fakeClock();
  row('a').querySelector('.check-hit').click();
  ok(isDone('a'), 'not saved immediately');
  eq($('[data-undo="a"]').textContent, 'Undo 5'); ok(!shown('#toast'), 'a second Undo is shown');
  clock.add(3000); await until(() => $('[data-undo="a"]').textContent === 'Undo 2', 'countdown');
  clock.add(3000); await until(() => row('a')?.classList.contains('leaving'), 'slide');
  ok(row('a').getAnimations().length > 0, 'no animation');
  await until(() => !row('a'), 'row removed');
  ok(row('b'), 'other task disappeared');
});
test('Undo in the row brings the task back, and it stays', async () => {
  await load([make('a', { repeat: 'daily', due: iso() })]); const clock = fakeClock();
  row('a').querySelector('.check-hit').click();
  ok(row('a').textContent.includes('Next: Tomorrow'), 'next date not shown');
  $('[data-undo="a"]').click();
  eq(stored().map(t => [t.id, t.status]), [['a', 'active']]); ok(!$('[data-undo]'), 'still counting');
  clock.add(6000); await sleep(900); ok(row('a') && isActive('a'), 'row left anyway');
});
test('a finished row keeps its place, and Up next moves on', async () => {
  await load([make('a', { priority: 'high' }), make('b'), make('c')]);
  eq($('.up-next-title').textContent, 'Task a');
  $('[data-dn]').click();
  eq($$('[data-task-id]').map(li => li.dataset.taskId)[0], 'a'); ok($('.up-next-title').textContent !== 'Task a', 'still up next');
});
test('a double tap completes only once', async () => {
  await load([make('a', { repeat: 'daily', due: iso() })]);
  const check = row('a').querySelector('.check-hit');
  check.click(); row('a').querySelector('.check-hit').click();
  ok(isDone('a'), 'second tap reopened it');
  eq(stored().length, 2, 'task count');
});
test('two tasks completed quickly both go', async () => {
  await load([make('a'), make('b'), make('c')]); const clock = fakeClock();
  row('a').querySelector('.check-hit').click(); await sleep(100);
  row('b').querySelector('.check-hit').click(); clock.add(6000);
  await until(() => !row('a') && !row('b'), 'rows removed');
  ok(row('c') && isActive('c'), 'third task affected');
});
test('undo during the slide brings the task back', async () => {
  await load([make('a')]);
  swipe('a', 150);
  $('#toast-undo').click();
  await sleep(900);
  ok(isActive('a') && row('a') && !row('a').classList.contains('leaving'), 'task not restored');
});

// ---------- Steps ----------
test('the title opens details and the rest of the row opens its steps', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-main').click();
  ok(shown('[data-steps="a"]') && !shown('#detail-modal'), 'steps not opened');
  row('a').querySelector('.task-main').click(); ok(!$('[data-steps]'), 'steps not closed');
  row('a').querySelector('.task-title').click(); ok(shown('#detail-modal'), 'details not opened');
});
test('a quick list becomes steps in the row and the details', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-main').click();
  const type = (input, v) => { input.value = v; input.dispatchEvent(new win.Event('input')); };
  type($('[data-steps] input'), 'milk, eggs; 1,000 nails, ');
  eq($('[data-steps] form button').textContent, 'Add 3');
  $('[data-steps] form button').click();
  eq(task('a').subtasks.map(s => s.text), ['milk', 'eggs', '1,000 nails']);
  ok(doc.activeElement === $('[data-steps] input'), 'cannot keep typing');
  $('[data-steps] [data-st]').click(); ok(task('a').subtasks[0].done, 'not ticked');
  ok(shown('[data-steps]'), 'steps closed after ticking');
  eq($$('.up-steps button').map(b => b.textContent), ['eggs', '1,000 nails']);
  $('.up-steps button').click(); ok(task('a').subtasks[1].done, 'Up next did not tick it');
  row('a').querySelector('.task-title').click();
  const dt = new win.DataTransfer(); dt.setData('text', '- bread\n- jam\n');
  $('#d-sub-in').dispatchEvent(new win.ClipboardEvent('paste', { clipboardData: dt, cancelable: true }));
  eq($('#d-sub-in').value, 'bread, jam'); $('#detail-save-btn').click();
  eq(task('a').subtasks.length, 5);
});
test('another row finishing does not lose what you are typing', async () => {
  await load([make('a'), make('b')]);
  row('a').querySelector('.task-main').click();
  $('[data-steps] input').value = 'half a wo'; $('[data-steps] input').focus();
  row('b').querySelector('.check-hit').click();
  eq($('[data-steps] input').value, 'half a wo'); ok(doc.activeElement === $('[data-steps] input'), 'focus lost');
});

// ---------- Swipe ----------
test('swipe right completes an active task without opening it', async () => {
  await load([make('a')]);
  swipe('a', 150);
  row('a').querySelector('.task-title').click();
  ok(!shown('#detail-modal'), 'details opened');
  ok(isDone('a'), 'not completed');
  await until(() => !row('a'), 'row removed');
});
test('swipe left in History makes the task active', async () => {
  await load([doneTask('a')], 'history');
  swipe('a', -150);
  ok(isActive('a'), 'still done');
  await until(() => !row('a'), 'row removed');
  tab('now'); ok(row('a'), 'not in Now');
});
test('short, vertical, cancelled and mouse drags do nothing', async () => {
  await load([make('a')]);
  swipe('a', 40); swipe('a', -40); swipe('a', 30, { dy: 200 });
  swipe('a', 150, { end: 'pointercancel' }); swipe('a', 150, { pointerType: 'mouse' });
  ok(isActive('a'), 'task was completed');
  await sleep(250);
  ok(!/swiping/.test(row('a').className) && !row('a').dataset.act && !row('a').style.transform, 'row did not settle back');
});

// ---------- History ----------
test('History rows show revert and delete', async () => {
  await load([doneTask('a'), doneTask('b')], 'history');
  ok(shown('[data-task-id="a"] .row-act[data-reopen]'), 'revert not visible on a phone-width screen');
  ok(shown('[data-task-id="a"] [data-delete]'), 'delete not visible');
  row('a').querySelector('.row-act[data-reopen]').click();
  ok(isActive('a'), 'revert did not reopen');
  await until(() => !row('a'), 'row removed');
  row('b').querySelector('[data-delete]').click();
  ok(!task('b'), 'not deleted');
  $('#toast-undo').click(); ok(task('b'), 'delete not undoable');
});
test('reverting a repeating task takes back its untouched next copy', async () => {
  await load([make('a', { repeat: 'daily', due: iso() })]);
  row('a').querySelector('.check-hit').click();
  eq(stored().length, 2, 'after completing'); tab('history');
  row('a').querySelector('.row-act[data-reopen]').click();
  eq(stored().map(t => t.id), ['a'], 'after reverting');
});
test('reverting a repeating task keeps an edited next copy', async () => {
  await load([make('a', { repeat: 'daily', due: iso() })]);
  row('a').querySelector('.check-hit').click();
  const list = stored(); list.find(t => t.id !== 'a').notes = 'mine';
  await load(list, 'history');
  row('a').querySelector('.row-act[data-reopen]').click();
  eq(stored().length, 2, 'task count');
});

// ---------- Not done ----------
test('swipe left removes a task as not done', async () => {
  await load([make('a')]);
  swipe('a', -150);
  eq(task('a').status, 'missed'); eq(row('a').dataset.act, 'missed');
  await until(() => !row('a'), 'row removed');
  tab('history'); ok(row('a').textContent.includes('Not done'), 'not labelled');
  ok(row('a').querySelector('.task-title.missed'), 'not coloured as not done');
});
test('X marks the selected task not done, and undo brings it back', async () => {
  await load([make('a')]);
  key('j'); key('x'); eq(task('a').status, 'missed');
  key('z', { ctrlKey: true }); ok(isActive('a'), 'not restored');
});
test('swipe right in History deletes, and undo restores', async () => {
  await load([missedTask('a')], 'history');
  swipe('a', 150); ok(!task('a'), 'not deleted');
  $('#toast-undo').click(); eq(task('a').status, 'missed');
});
test('tapping the mark in History switches the result', async () => {
  await load([doneTask('a')], 'history');
  row('a').querySelector('.check-hit').click(); eq(task('a').status, 'missed');
  row('a').querySelector('.check-hit').click(); eq(task('a').status, 'done');
});
test('History filters show done, not done or both', async () => {
  await load([doneTask('a'), missedTask('b')], 'history');
  const ids = () => $$('[data-task-id]').map(li => li.dataset.taskId).sort();
  eq(ids(), ['a', 'b']);
  $('[data-hist="done"]').click(); eq(ids(), ['a']);
  $('[data-hist="missed"]').click(); eq(ids(), ['b']);
  row('b').querySelector('.check-hit').click(); eq(ids(), []);
  $('[data-hist="all"]').click(); eq(ids(), ['a', 'b']);
});
test('not doing yesterday\'s daily task counts for yesterday and leaves today', async () => {
  await load([make('a', { repeat: 'daily', due: iso(-1) })]);
  swipe('a', -150);
  const next = stored().find(t => t.id !== 'a');
  eq([task('a').day, next.due, next.status, next.seriesId], [iso(-1), iso(), 'active', 's']);
});
test('doing an overdue daily task counts for today', async () => {
  await load([make('a', { repeat: 'daily', due: iso(-3) })]);
  swipe('a', 150);
  eq([task('a').day, stored().find(t => t.id !== 'a').due], [iso(), iso(1)]);
});
test('a weekly task finished late keeps its weekday', async () => {
  await load([make('a', { repeat: 'weekly', due: iso(-2) })]);
  swipe('a', 150); eq(stored().find(t => t.id !== 'a').due, iso(5));
});
test('clearing History keeps repeating records', async () => {
  await load([make('open'), doneTask('once'), missedTask('rep', { repeat: 'daily' })], 'history');
  $('[data-action="clear-done"]').click();
  eq(stored().map(t => t.id).sort(), ['open', 'rep']);
});

// ---------- Report ----------
const day = d => $(`[data-day="${iso(d)}"]`);
const report = () => ['streak', 'best', 'rate'].map(k => $(`#rep-${k}`).textContent);
const rep = (id, d, status = 'done', extra = {}) => closedTask(id, status, { repeat: 'daily', due: iso(d), ...extra });
test('the report shows streak, best and rate', async () => {
  await load([make('now', { repeat: 'daily', due: iso() }), rep('a', -1), rep('b', -2), rep('c', -3, 'missed'), rep('d', -4), rep('e', -5), rep('f', -6), rep('g', -8), rep('other', -7, 'missed', { seriesId: 'x' })]);
  row('now').querySelector('.task-title').click();
  eq(report(), ['2', '3', '6 of 7']);
  ok(day(-3).classList.contains('missed') && day(-1).classList.contains('done'), 'wrong marks');
  ok(!/done|missed/.test(day(-7).className), 'another task or an empty day was counted');
});
test('tapping days corrects, fills in and finishes today', async () => {
  await load([make('now', { repeat: 'daily', due: iso() }), rep('a', -1, 'missed')]);
  row('now').querySelector('.task-title').click();
  eq(report(), ['0', '0', '0 of 1']);
  day(-1).click(); eq(task('a').status, 'done');
  day(-2).click(); eq(report(), ['2', '2', '2 of 2']);
  eq(stored().length, 3); day(0).click();
  ok(isDone('now'), 'today not finished'); eq(report(), ['3', '3', '3 of 3']);
  eq(stored().filter(t => t.status === 'active').map(t => t.due), [iso(1)], 'next copy');
  $('#toast-undo').click(); ok(isActive('now'), 'not undone'); eq(report(), ['2', '2', '2 of 2'], 'after undo');
});
test('weekly tasks list their dates, one-time tasks have no report', async () => {
  const w = { repeat: 'weekly' };
  await load([make('w', { ...w, due: iso() }), rep('a', -7, 'done', w), rep('b', -14, 'done', w), rep('c', -35, 'done', w), make('once')]);
  row('w').querySelector('.task-title').click();
  eq(report(), ['2', '2', '3 of 3']); eq($$('[data-day]').length, 3);
  $('#detail-save-btn').click(); row('once').querySelector('.task-title').click();
  ok(!$('#d-report'), 'one-time task has a report');
});
test('a task made repeating gets a report', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-title').click();
  $('#d-repeat').click(); $('[data-rep="daily"]').click();
  ok($('#d-report') && task('a').seriesId, 'no report');
});

// ---------- Adding and the details ----------
test('adding one task opens its details, several do not', async () => {
  await load([]);
  add('Buy milk'); ok(shown('#detail-modal'), 'not opened'); eq($('#d-title').value, 'Buy milk');
  ok($(`[data-dd="${iso()}"]`).classList.contains('active'), 'Today not selected');
  $('#detail-save-btn').click(); add('One\nTwo'); ok(!shown('#detail-modal'), 'opened for several');
});
test('Is goal? adds a goal from any tab, and then switches itself off', async () => {
  await load([]);
  const type = v => { $('#task-input').value = v; $('#task-input').dispatchEvent(new win.Event('input')); };
  ok(!$('#is-goal'), 'shown before typing');
  type('Get fit'); $('#is-goal').click(); eq($('#is-goal').getAttribute('aria-pressed'), 'true');
  $('#add-submit').click();
  eq([goals().map(g => g.title), stored().length], [['Get fit'], 0]); $('#goal-save-btn').click();
  type('Buy milk'); eq($('#is-goal').getAttribute('aria-pressed'), 'false');
});
test('priority is Normal or Urgent, and older levels become Normal', async () => {
  await load([make('a', { priority: 'medium' }), make('b', { priority: 'high' })]);
  eq(['a', 'b'].map(id => task(id).priority), ['none', 'high']);
  row('a').querySelector('.task-title').click();
  eq($$('[data-dp]').map(b => b.textContent), ['Normal', 'Urgent']);
  $('[data-dp="high"]').click(); eq(task('a').priority, 'high');
});
test('alternate days and weekends repeat on the right days', async () => {
  await load([make('a', { repeat: 'alternate', due: iso() }), make('b', { repeat: 'weekends', seriesId: 'w', due: iso() })]);
  const next = id => { row(id).querySelector('.check-hit').click(); return stored().find(t => t.id === task(id).nextId).due; };
  eq(next('a'), iso(2));
  const d = next('b'), day = new Date(`${d}T12:00`).getDay(); ok(d > iso() && [0, 6].includes(day), d);
});
test('a birthday moves to its next date and comes back a year later', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-title').click(); $('#d-repeat').click(); $('[data-rep="yearly"]').click();
  const past = iso(2), born = `1990${past.slice(4)}`;
  if (past.slice(5) === '02-29') return;
  $('#d-due').value = born; $('#d-due').dispatchEvent(new win.Event('change'));
  eq([task('a').due, task('a').remindDays], [past, 3]);
  $('#detail-save-btn').click(); tab('upcoming'); row('a').querySelector('.check-hit').click();
  eq(stored().find(t => t.id !== 'a').due, `${+past.slice(0, 4) + 1}${past.slice(4)}`);
});
test('anniversaries remind once a day, from the chosen days before', async () => {
  const y = { repeat: 'yearly' };
  const list = [make('soon', { ...y, due: iso(3), remindDays: 3 }), make('far', { ...y, due: iso(4), remindDays: 3 }), make('week', { ...y, due: iso(6), remindDays: 7 }), make('plain', { due: iso(1) })];
  await load(list);
  ok(shown('#remind-modal'), 'no reminder'); eq($$('[data-rem]').map(b => b.dataset.rem), ['soon', 'week']);
  $('#remind-ok').click(); ok(!shown('#remind-modal'), 'still open');
  await load(stored()); ok(!shown('#remind-modal'), 'shown twice in a day');
});

// ---------- Goals ----------
const goal = (id, extra = {}) => ({ id, title: `Goal ${id}`, why: '', due: null, status: 'active', closedAt: null, createdAt: Date.now(), ...extra });
const goals = () => JSON.parse(localStorage.getItem(GOALS));
const card = id => $(`[data-goal="${id}"]`);
test('typing on the Goals tab adds a goal as written, not a task', async () => {
  await load([], 'goals');
  add('Run 10k in 45m');
  eq([goals().map(g => g.title), stored().length], [['Run 10k in 45m'], 0]);
  $('#g-why').value = 'Feel fit'; $('#g-why').dispatchEvent(new win.Event('input'));
  $('#g-due').value = iso(90); $('#g-due').dispatchEvent(new win.Event('change'));
  $('#g-step').value = 'Run daily 7am'; $('#goal-save-btn').click();
  const g = goals()[0], t = stored()[0];
  eq([g.why, g.due, t.title, t.repeat, t.goalId], ['Feel fit', iso(90), 'Run', 'daily', g.id]);
  ok(!shown('#goal-modal') && card(g.id).textContent.includes('Next: Run'), 'next step not shown');
  tab('now'); ok(row(t.id).textContent.includes('Run 10k in 45m'), 'task does not name its goal');
});
test('a goal counts this week\'s results and asks for a missing step', async () => {
  await load([doneTask('a', { goalId: 'g' }), missedTask('b', { goalId: 'g' }), doneTask('old', { goalId: 'g', due: iso(-9) }), doneTask('other')], 'goals', [goal('g')]);
  const text = card('g').textContent;
  ok(text.includes('1 done · 1 not done') && text.includes('No next step yet'), text);
  $('[data-gstep]').click(); ok(shown('#g-step'), 'step box not opened');
});
test('linking a repeating task links all of it, and the next copy stays linked', async () => {
  await load([make('a', { repeat: 'daily', due: iso() }), closedTask('b', 'done', { repeat: 'daily', seriesId: 's', due: iso(-1) })], 'now', [goal('g')]);
  row('a').querySelector('.task-title').click();
  $('#d-goal').value = 'g'; $('#d-goal').dispatchEvent(new win.Event('change')); $('#detail-save-btn').click();
  row('a').querySelector('.check-hit').click();
  eq(stored().map(t => t.goalId), ['g', 'g', 'g']);
});
test('a task becomes a goal with its steps as tasks, and undo brings it back', async () => {
  await load([make('a', { notes: 'For work', due: iso(60), tags: ['work'], subtasks: [{ id: '1', text: 'Pick course', done: true }, { id: '2', text: 'Book exam', done: false }] })], 'upcoming');
  row('a').querySelector('.task-title').click(); $('#d-to-goal').click();
  const g = goals()[0];
  eq([g.title, g.why, g.due], ['Task a', 'For work\nAlready done: Pick course', iso(60)]);
  eq(stored().map(t => [t.title, t.goalId, t.tags]), [['Book exam', g.id, ['work']]]);
  ok(shown('#goal-modal') && !shown('#detail-modal'), 'goal not opened');
  $('#toast-undo').click();
  eq([goals().length, stored().map(t => t.id)], [0, ['a']]); ok(!shown('#goal-modal'), 'goal still open');
});
test('a repeating task made a goal stays as its habit, with its records', async () => {
  await load([make('a', { repeat: 'daily', due: iso() }), closedTask('b', 'done', { repeat: 'daily', seriesId: 's', due: iso(-1) })]);
  row('a').querySelector('.task-title').click(); $('#d-to-goal').click();
  const g = goals()[0]; eq(stored().map(t => [t.id, t.goalId]), [['a', g.id], ['b', g.id]]);
});
test('an achieved goal moves to History and can come back', async () => {
  await load([], 'goals', [goal('a'), goal('b')]);
  card('a').click(); $('[data-gs="achieved"]').click();
  card('b').click(); $('[data-gs="dropped"]').click();
  eq(goals().map(g => g.status), ['achieved', 'dropped']); ok(!card('a'), 'still on Goals');
  tab('history'); ok(card('a') && card('b'), 'not in History');
  $('[data-hist="done"]').click(); ok(card('a') && !card('b'), 'filter ignores goals');
  card('a').click(); $('#goal-undo-btn').click(); eq(goals()[0].status, 'active');
});
test('deleting a goal keeps its tasks, and undo restores the link', async () => {
  await load([make('a', { goalId: 'g' })], 'goals', [goal('g')]);
  card('g').click(); $('#goal-delete-btn').click();
  eq([goals().length, task('a').goalId], [0, undefined]);
  $('#toast-undo').click(); eq([goals().length, task('a').goalId], [1, 'g']);
});
test('a backup brings back tasks and goals, and old backups still import', async () => {
  const importFile = async data => {
    const dt = new win.DataTransfer(); dt.items.add(new win.File([JSON.stringify(data)], 'b.json'));
    const read = win.FileReader.prototype.readAsText;
    const finished = new Promise(r => { win.FileReader.prototype.readAsText = function (f) { this.addEventListener('loadend', () => r()); read.call(this, f); }; });
    const input = $('#import-file'); input.files = dt.files; input.dispatchEvent(new win.Event('change'));
    await finished; win.FileReader.prototype.readAsText = read;
    ok($('#toast-msg').textContent.startsWith('Imported'), $('#toast-msg').textContent);
  };
  await load([make('x', { goalId: 'g' })], 'now', [goal('g')]);
  let blob; win.URL.createObjectURL = b => { blob = b; return '#'; };
  $('[data-action="export-json"]').click();
  const backup = JSON.parse(await blob.text());
  await load([]); await importFile(backup);
  eq([task('x').goalId, goals().map(g => g.id)], ['g', ['g']]);
  await importFile([{ id: 'old', title: 'Old', done: true, doneAt: Date.now() }]);
  eq([task('old').status, goals().length], ['done', 1]);
});

// ---------- Profiles ----------
const reload = async () => { await new Promise(r => { frame.onload = r; frame.src = `../index.html?${Math.random()}`; }); win = frame.contentWindow; doc = frame.contentDocument; };
const pick = name => { $('#btn-profile').click(); $$('[data-profile]').find(b => b.querySelector('span').textContent === name).click(); };
const newProfile = name => { $('#btn-profile').click(); $('#profile-new').value = name; $('#profile-form button').click(); };
const rowTitles = () => $$('.task-title').map(b => b.textContent);
const inProfile = id => JSON.parse(localStorage.getItem(`${TASKS}:${id}`));
test('existing data is in Me, and a new user starts empty', async () => {
  await load([make('a')]); localStorage.removeItem(PROFILES); await reload();
  eq([rowTitles(), $('#btn-profile').textContent], [['Task a'], 'M']);
  ok(!shown('#dummy-bar') && $('#menu-reset').classList.contains('hidden'), 'testing tools shown in Me');
  siftKeys().forEach(k => localStorage.removeItem(k)); await reload(); eq(rowTitles(), []);
});
test('Dummy has its own sample data and never touches Me', async () => {
  await load([make('a')], 'now', [goal('g')]);
  pick('Dummy');
  ok(shown('#dummy-bar') && !rowTitles().includes('Task a') && rowTitles().length > 2, 'no sample data');
  if (shown('#remind-modal')) $('#remind-ok').click();
  add('Test only'); $('#detail-save-btn').click();
  eq([stored().map(t => t.id), goals().map(g => g.id)], [['a'], ['g']], 'Me while in Dummy');
  $('[data-action="load-samples"]').click(); ok(!inProfile('dummy').some(t => t.title === 'Test only'), 'not reset');
  await reload(); ok(shown('#dummy-bar'), 'profile forgotten after reopening');
  if (shown('#remind-modal')) $('#remind-ok').click();
  $('#dummy-leave').click(); eq(rowTitles(), ['Task a']);
});
test('undo and countdowns do not cross into another profile', async () => {
  await load([make('a')]); const clock = fakeClock();
  newProfile('Work'); add('Report'); $('#detail-save-btn').click();
  row(inProfile(JSON.parse(localStorage.getItem(PROFILES)).active)[0].id).querySelector('.check-hit').click();
  pick('Me'); key('z', { ctrlKey: true }); clock.add(6000); await sleep(600);
  eq([stored().map(t => [t.id, t.status]), rowTitles()], [[['a', 'active']], ['Task a']]);
  pick('Work'); eq(rowTitles(), []); tab('history'); eq(rowTitles(), ['Report']);
});
test('profiles can be renamed and deleted, but Me cannot be deleted', async () => {
  await load([make('a')]); newProfile('Work'); add('Report'); $('#detail-save-btn').click();
  const id = JSON.parse(localStorage.getItem(PROFILES)).active;
  newProfile('work'); eq(JSON.parse(localStorage.getItem(PROFILES)).list.length, 3, 'same name twice');
  $(`[data-pedit="${id}"]`).click(); $('#profile-edit input').value = 'Office'; $('#profile-edit [type="submit"]').click();
  eq($('#btn-profile').textContent, 'O');
  $(`[data-pedit="${id}"]`).click(); $('#profile-delete').click(); ok(inProfile(id), 'deleted without asking');
  $('#profile-delete').click();
  eq([inProfile(id), $('#btn-profile').textContent, stored().length], [null, 'M', 1]);
  $('[data-pedit="me"]').click(); ok(!$('#profile-delete'), 'Me can be deleted');
});

// ---------- Data from 1.0 ----------
test('tasks saved by 1.0 load, and old repeats join one report', async () => {
  const old = (id, done, extra) => { const { status, closedAt, seriesId, ...t } = make(id, { title: 'Walk', repeat: 'daily', ...extra }); return { ...t, done, doneAt: done ? Date.now() - 86400000 : null }; };
  await load([old('a', false, { due: iso() }), old('b', true, { due: iso(-1) }), old('c', true, { title: 'Once', repeat: null })], 'done');
  ok(row('b') && row('c') && !row('a'), 'wrong tasks in History');
  const [a, b, c] = ['a', 'b', 'c'].map(task);
  eq([a.status, b.status, b.day, c.status], ['active', 'done', iso(-1), 'done']);
  ok(a.seriesId && a.seriesId === b.seriesId && !c.seriesId, 'series not linked');
  ok(!('done' in a) && !('doneAt' in b), 'old fields left behind');
});

// ---------- Versions and install ----------
test('the version list opens and matches the footer', async () => {
  await load([]);
  const list = await (await fetch('../versions.json')).json();
  eq($('#version').textContent, `v${list[0].version}`);
  for (const v of list) ok(!isNaN(Date.parse(v.released)) && v.changes.length && v.contributors.length, `incomplete entry ${v.version}`);
  $('#version').click();
  await until(() => $$('#versions-list h3').length === list.length, 'versions listed');
});
test('Install shows only when offered and not already installed', async () => {
  await load([]);
  ok(!shown('#install-again'), 'shown without an offer');
  let installed = [{}]; win.navigator.getInstalledRelatedApps = async () => installed;
  win.dispatchEvent(new win.Event('beforeinstallprompt')); await sleep(50);
  ok(!shown('#install-again'), 'shown although installed');
  installed = []; win.dispatchEvent(new win.Event('beforeinstallprompt')); await sleep(50);
  ok(shown('#install-again'), 'not shown when offered');
  win.dispatchEvent(new win.Event('appinstalled')); ok(!shown('#install-again'), 'still shown after installing');
});

// ---------- Details ----------
test('details of a done task offer Undo', async () => {
  await load([doneTask('a')], 'history');
  row('a').querySelector('.task-title').click();
  ok(shown('#detail-undo-btn'), 'no Undo');
  $('#detail-undo-btn').click();
  ok(isActive('a') && !shown('#detail-modal'), 'not reopened and closed');
});
test('details of an active task keep Save in view and offer no Undo', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-title').click();
  ok(!shown('#detail-undo-btn'), 'Undo shown');
  const sheet = $('.sheet'); sheet.scrollTop = sheet.scrollHeight;
  const save = $('#detail-save-btn').getBoundingClientRect(), box = sheet.getBoundingClientRect();
  ok(save.top >= box.top && save.bottom < box.top + 80, 'Save scrolled away');
});
test('Delete in the details removes the task and can be undone', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-title').click(); $('#detail-delete-btn').click();
  ok(!task('a') && !shown('#detail-modal'), 'not deleted and closed');
  $('#toast-undo').click(); ok(task('a'), 'not restored');
});
test('Edit in Up next opens that task', async () => {
  await load([make('a'), make('b', { priority: 'high' })]);
  $('[data-edit]').click();
  ok(shown('#detail-modal'), 'not opened'); eq($('#d-title').value, 'Task b');
});
test('Save keeps everything typed, including an unadded step, and closes', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-title').click();
  $('#d-title').value = 'New title'; $('#d-tags').value = 'Home, #work'; $('#d-sub-in').value = 'First step';
  $('#detail-save-btn').click();
  const t = task('a');
  eq([t.title, t.tags, t.subtasks.map(s => s.text)], ['New title', ['home', 'work'], ['First step']]);
  ok(!shown('#detail-modal'), 'still open');
});
test('Save with an empty title keeps the old one', async () => {
  await load([make('a')]);
  row('a').querySelector('.task-title').click();
  $('#d-title').value = ' '; $('#detail-save-btn').click();
  eq(task('a').title, 'Task a');
});

// ---------- Undo ----------
test('Ctrl+Z restores a completed task', async () => {
  await load([make('a')]);
  row('a').querySelector('.check-hit').click(); key('z', { ctrlKey: true });
  ok(isActive('a'), 'still done');
});

(async () => {
  // The live site shares storage with these tests, so never run there.
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) { log.textContent = 'Tests only run locally.'; log.dataset.status = 'refused'; return; }
  const saved = siftKeys().map(k => [k, localStorage.getItem(k)]);
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); if (win.__error) throw new Error(`Uncaught: ${win.__error}`); log.textContent += `ok    ${name}\n`; }
    catch (e) { failed++; log.textContent += `FAIL  ${name}\n      ${e.message}\n`; }
  }
  frame.remove();
  siftKeys().forEach(k => localStorage.removeItem(k));
  for (const [k, v] of saved) localStorage.setItem(k, v);
  log.textContent += `\n${tests.length - failed} passed, ${failed} failed\n`;
  log.dataset.status = failed ? 'failed' : 'passed';
})();
