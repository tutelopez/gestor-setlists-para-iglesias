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
  assert.equal(f.hear('cadenas rotas ya estan', false, 6000), lineOf('Las cadenas'));
});

test('one word far away does not move the sheet, a whole line does, also back to the chorus', () => {
  const f = follow();
  f.hear('por tu sangre hoy tengo libertad', true, 1000);
  assert.equal(f.hear('cristo', true, 12000), null);
  assert.equal(f.hear('porque cristo me liberó', true, 24000), lineOf('Porque'));
  assert.equal(f.hear('[unk]', true, 34000), null);
  assert.equal(f.hear('tu gracia me rescató', true, 44000), lineOf('Tu gracia'));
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
