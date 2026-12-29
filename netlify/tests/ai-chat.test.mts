import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSystemPrompt,
  extractAiPayload,
  extractMusicSearchTerm,
  sanitizeCards,
  wantsWebSearch,
} from '../lib/ai-parse.mts';

test('wantsWebSearch detects internet and latest-release music queries', () => {
  assert.equal(wantsWebSearch('Dame las últimas canciones de Miel San Marcos'), true);
  assert.equal(wantsWebSearch('Busca en internet canciones nuevas de adoración 2026'), true);
  assert.equal(wantsWebSearch('¿Cómo agrego una canción para el ensayo?'), false);
  assert.equal(wantsWebSearch('Recomiéndame 5 canciones rápidas de mi repertorio'), false);
});

test('extractMusicSearchTerm strips Spanish filler words to keep artist/title', () => {
  assert.equal(
    extractMusicSearchTerm('Dame una lista con las últimas canciones de Miel San Marcos'),
    'Miel San Marcos'
  );
  assert.equal(
    extractMusicSearchTerm('Agrega La Bondad de Dios para el ensayo'),
    'Bondad Dios'
  );
});

test('extractAiPayload parses fenced JSON and filters invalid songIds from cards', () => {
  const validIds = new Set(['song-1', 'song-2']);
  const raw = [
    '```json',
    JSON.stringify({
      reply: 'Aquí tienes dos canciones y un atajo.',
      cards: [
        {
          type: 'repertoire_song',
          songId: 'song-1',
          title: 'Tu Fidelidad',
          artist: 'Marcos Witt',
          key: 'D',
          tempo: 'lenta',
        },
        {
          type: 'repertoire_song',
          songId: 'inventado-999',
          title: 'Falsa',
          artist: 'X',
          key: 'C',
          tempo: 'lenta',
        },
        {
          type: 'guide_step',
          title: 'Ir a Nuevas',
          summary: 'Toca + Proponer',
          target: 'new_songs',
        },
        {
          type: 'guide_step',
          title: 'Inválida',
          summary: 'No existe',
          target: 'otra_cosa',
        },
      ],
    }),
    '```',
  ].join('\n');

  const parsed = extractAiPayload(raw, validIds);
  assert.equal(parsed.reply, 'Aquí tienes dos canciones y un atajo.');
  assert.equal(parsed.cards.length, 2);
  assert.equal(parsed.cards[0].type, 'repertoire_song');
  assert.equal(parsed.cards[1].type, 'guide_step');
});

test('extractAiPayload gracefully falls back to plain text if model skips JSON', () => {
  const parsed = extractAiPayload('Para agregar una canción ve a Canciones → Nuevas.', new Set());
  assert.equal(parsed.reply, 'Para agregar una canción ve a Canciones → Nuevas.');
  assert.deepEqual(parsed.cards, []);
});

test('sanitizeCards rejects non-http URLs on new_song cards', () => {
  const cards = sanitizeCards(
    [
      {
        type: 'new_song',
        title: 'La Bondad de Dios',
        artist: 'Bethel',
        suggestedKey: 'A',
        tempo: 'lenta',
        youtubeUrl: 'javascript:alert(1)',
      },
    ],
    new Set()
  );
  assert.equal(cards.length, 1);
  assert.equal(cards[0].type, 'new_song');
  if (cards[0].type === 'new_song') {
    assert.equal(cards[0].youtubeUrl, undefined);
  }
});

test('buildSystemPrompt includes repertoire songs and app tutorial instructions', () => {
  const prompt = buildSystemPrompt({
    churchName: 'Iglesia Puerta del Cielo',
    userRole: 'musician',
    userName: 'Ana',
    songs: [
      { id: 's1', title: 'Grande y Fuerte', artist: 'Miel San Marcos', key: 'Am', tempo: 'rapida' },
    ],
    rehearsalSongs: [],
  });
  assert.match(prompt, /Grande y Fuerte/);
  assert.match(prompt, /Cómo agregar o proponer una canción para el ensayo/);
  assert.match(prompt, /Integrante Músico/);
});
