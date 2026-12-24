import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBackStack } from '../../src/lib/backStack.ts';

/** A browser with the app open; `left` turns true when Back takes the person out of it. */
function browser() {
  const entries: unknown[] = [null];
  let index = 0;
  let tasks: (() => void)[] = [];
  const env = {
    left: false,
    dialog: false,
    entries,
    at: () => index,
    step,
    settle,
    back,
    stack: null! as ReturnType<typeof createBackStack>,
  };
  const history = {
    get state() {
      return entries[index];
    },
    pushState(state: unknown) {
      entries.splice(index + 1);
      entries.push(state);
      index += 1;
    },
    go(delta: number) {
      tasks.push(() => {
        if (index + delta < 0) {
          env.left = true;
          return;
        }
        index += delta;
        env.stack.onPop(entries[index], () => {
          const had = env.dialog;
          env.dialog = false;
          return had;
        });
      });
    },
  };
  function step() {
    const now = tasks;
    tasks = [];
    now.forEach((run) => run());
  }
  function settle() {
    while (tasks.length) step();
  }
  function back() {
    history.go(-1);
    settle();
  }
  env.stack = createBackStack(history, (run) => tasks.push(run));
  return env;
}

function screen(b: ReturnType<typeof browser>, name: string, closed: string[]) {
  const remove = b.stack.open({
    close: () => {
      closed.push(name);
      remove();
    },
  });
  return remove;
}

test('Back closes the screens one by one and only then leaves the app', () => {
  const b = browser();
  const closed: string[] = [];
  screen(b, 'agenda', closed);
  b.settle();
  screen(b, 'song', closed);
  b.settle();

  b.back();
  assert.deepEqual(closed, ['song']);
  b.back();
  assert.deepEqual(closed, ['song', 'agenda']);
  assert.equal(b.left, false);
  b.back();
  assert.equal(b.left, true);
});

test('a screen closed with its own button leaves no Back press without effect', () => {
  const b = browser();
  const remove = screen(b, 'song', []);
  b.settle();
  remove();
  b.settle();
  assert.equal(b.at(), 0);
  b.back();
  assert.equal(b.left, true);
});

test('a screen that replaces another takes over its entry', () => {
  const b = browser();
  const closed: string[] = [];
  const remove = screen(b, 'song', closed);
  b.settle();
  remove();
  screen(b, 'songs', closed);
  b.settle();
  assert.equal(b.entries.length, 2);
  b.back();
  assert.deepEqual(closed, ['songs']);
  assert.equal(b.left, false);
});

test('a screen opened while another closes is not lost', () => {
  const b = browser();
  const closed: string[] = [];
  const remove = screen(b, 'song', closed);
  b.settle();
  remove();
  b.step(); // The rewind is asked for, but the browser has not done it yet
  assert.equal(b.at(), 1);
  screen(b, 'more', closed);
  b.settle();
  b.back();
  assert.deepEqual(closed, ['more']);
  assert.equal(b.left, false);
});

test('Back closes an open dialog and keeps the screen under it', () => {
  const b = browser();
  const closed: string[] = [];
  screen(b, 'song', closed);
  b.settle();
  b.dialog = true;
  b.back();
  assert.deepEqual(closed, []);
  assert.equal(b.dialog, false);
  b.back();
  assert.deepEqual(closed, ['song']);
  assert.equal(b.left, false);
});
