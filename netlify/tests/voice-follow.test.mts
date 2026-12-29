import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAndTransposeLyrics } from '../../src/lib/chords.ts';
import { applySongOrder } from '../../src/lib/songOrder.ts';
import { buildVoiceGuide, createVoiceFollower, sungText } from '../../src/lib/voiceFollow.ts';

const SONG = `[Verso 1]
G        D
Por tu sangre hoy tengo libertad
Las cadenas rotas ya están
{nota: Suave}
En tu presencia puedo celebrar
Tu victoria hoy voy a cantar

[Coro]
Libre soy, libre soy (x2)
Tu gracia me rescató
Danzaré, cantaré
Porque Cristo me liberó`;
const LINES = parseAndTransposeLyrics(SONG, 0, 'G');
const lineOf = (text: string) => LINES.findIndex((line) => line.text.startsWith(text));
const follow = () => createVoiceFollower(buildVoiceGuide(LINES));

test('only what is sung is listened for: no chords, titles, notes or repeat marks', () => {
  const { phrases } = buildVoiceGuide(LINES);
  assert.equal(phrases.length, 8);
  assert.equal(phrases[0], 'por tu sangre hoy tengo libertad');
  assert.ok(phrases.includes('libre soy libre soy'));
  assert.equal(sungText('¡Digno, Señor! (bis)'), 'digno señor');
});

test('it goes on to the next line with part of its words, with or without accents', () => {
  const f = follow();
  assert.equal(f.hear('hoy', false, 1000), null);
  assert.equal(f.hear('sangre hoy tengo libertad', false, 2000), lineOf('Por tu'));
  assert.equal(f.hear('', true, 3000), null);
  assert.equal(f.hear('cadenas rotas', false, 5000), lineOf('Las cadenas'));
  // Already there: nothing to move
  assert.equal(f.hear('cadenas rotas ya estan', false, 6000), null);
});

test('one word far away does not move the sheet, but singing on there does, also going back', () => {
  const f = follow();
  f.hear('por tu sangre hoy tengo libertad', true, 1000);
  assert.notEqual(f.hear('cristo', true, 12000), lineOf('Porque'));
  assert.equal(f.hear('porque cristo me liberó', true, 24000), lineOf('Porque'));
  assert.equal(f.hear('[unk]', true, 34000), null);
  assert.equal(f.hear('tu gracia me rescató', true, 44000), lineOf('Tu gracia'));
});

test('it waits at the start until someone sings, and does not run away in a long silence', () => {
  const f = follow();
  for (let now = 0; now < 60000; now += 250) assert.equal(f.hear('', false, now), null);
  f.hear('por tu sangre hoy tengo libertad', true, 60000);
  let line = lineOf('Por tu');
  for (let now = 60250; now < 240000; now += 250) line = f.hear('[unk]', false, now) ?? line;
  assert.ok(line <= lineOf('En tu presencia'), String(line));
});

test('it goes on through a line that was not understood', () => {
  const f = follow();
  f.hear('por tu sangre hoy tengo libertad', true, 1000);
  let line: number | null = null;
  for (let now = 1250; now <= 6000; now += 250) line = f.hear('', false, now) ?? line;
  assert.equal(line, lineOf('Las cadenas'));
  assert.equal(f.hear('en tu presencia puedo celebrar', true, 7000), lineOf('En tu presencia'));
});

test('when the recognizer changes its mind, what it said before does not count', () => {
  const f = follow();
  f.hear('por tu sangre hoy tengo libertad', true, 1000);
  f.hear('porque cristo', false, 2000);
  assert.equal(f.hear('las cadenas rotas', false, 2250) ?? lineOf('Las cadenas'), lineOf('Las cadenas'));
});

test('turned on in the middle of the song, it finds the place', () => {
  const f = follow();
  const found = f.hear('tu gracia me rescató', true, 1000);
  assert.equal(f.hear('danzaré cantaré', true, 4000) ?? found, lineOf('Danzaré'));
});

test('a song without lyrics is never followed', () => {
  const f = createVoiceFollower(buildVoiceGuide([]));
  f.moveTo(0);
  assert.equal(f.hear('hola', true, 1), null);
});

test('moving the sheet by hand sets the place to go on from', () => {
  const f = follow();
  f.moveTo(lineOf('Danzaré'));
  assert.equal(f.hear('cristo me liberó', false, 1000), lineOf('Porque'));
});

test('lines in the order of the service point to the sheet on screen', () => {
  const sheet = applySongOrder(LINES, ['Coro', 'Verso 1', 'Ya no está']);
  const found = createVoiceFollower(buildVoiceGuide(sheet)).hear('por tu sangre hoy tengo libertad', true, 1);
  assert.equal(sheet[found!].text, 'Por tu sangre hoy tengo libertad');
  assert.ok(!buildVoiceGuide(sheet).phrases.some((p) => p.includes('esta parte')));
});

test('titles typed as one more line are not sung, but a line that starts the same way is', () => {
  const sheet = parseAndTransposeLyrics('Segundo verso:\ncoro...\nPre-Estribillo:\nCoro celestial', 0);
  assert.deepEqual(buildVoiceGuide(sheet).phrases, ['coro celestial']);
});

test('with a loose word now and then it says that the voice is not clear, until it is', () => {
  const f = follow();
  for (let now = 0; now < 19000; now += 500) f.hear('', false, now);
  assert.ok(f.isClear(), 'an intro is not a problem yet');
  for (let now = 19000; now < 60000; now += 500) f.hear(now % 10000 ? '[unk]' : 'y', true, now);
  assert.ok(!f.isClear());
  assert.equal(f.hear('libertad', true, 59000), null, 'and the sheet stays where it is');
  assert.equal(f.hear('las cadenas rotas ya estan', true, 60000), lineOf('Las cadenas'));
  assert.ok(f.isClear());
});
