import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as whatsapp from '../../src/lib/whatsapp.ts';

const service: any = {
  id: 'group/2026-12-27',
  title: 'Culto Dominical',
  type: 'sunday',
  date: '2026-12-27',
  time: '10:00',
  items: [],
  crew: {
    Piano: 'Ana',
    Bajo: '—',
    'Guitarra acústica': 'Fede',
    Batería: 'Leo',
    'Voz principal': 'Juli y Fede',
    'Voz de apoyo': 'Camila',
  },
  crewConfirmations: { Piano: 'confirmed', Batería: 'declined' },
};
const APP = 'https://ipc-ministerio-alabanza.web.app';

test('people still to confirm are listed once, with every role they have pending', () => {
  assert.deepEqual(whatsapp.pendingCrew(service), [
    { name: 'Fede', roles: ['Guitarra acústica', 'Voz principal'] },
    { name: 'Juli', roles: ['Voz principal'] },
    { name: 'Camila', roles: ['Voz de apoyo'] },
  ]);
});

test('the pending message names who is missing and nobody who already answered', () => {
  const msg = whatsapp.buildWhatsAppPendingMessage(service, 'Domingos');
  assert.match(msg, /Faltan confirmar \(3\)/);
  assert.match(msg, /• \*Fede\* · Guitarra acústica, Voz principal/);
  assert.doesNotMatch(msg, /Ana|Leo|—/);
  assert.match(msg, /Domingo, 27 de diciembre · 10:00 hs/);
  assert.ok(msg.endsWith(whatsapp.serviceUrl(service.id)));
});

test('the confirm message invites the whole group with the link and names nobody', () => {
  const msg = whatsapp.buildWhatsAppConfirmMessage(service, 'Domingos');
  assert.match(msg, /Culto Dominical/);
  assert.doesNotMatch(msg, /Fede|Juli|Camila/);
  assert.match(msg, /toca Sí, voy o No puedo/); // The names of the buttons in the app
  assert.ok(msg.endsWith(whatsapp.serviceUrl(service.id)));
});

test('the link carries the service id and is read back unchanged', () => {
  const url = whatsapp.serviceUrl(service.id);
  assert.ok(url.startsWith(`${APP}/?servicio=`));
  assert.equal(whatsapp.serviceIdFromUrl(new URL(url).search), service.id);
  assert.equal(whatsapp.serviceIdFromUrl('?invite=abc'), null);
});

test('the setlist message gives each song its key and singer, also for events', () => {
  const songs: any = [{ id: 's1', title: 'Te doy gloria', artist: 'Marcos Witt', tempo: 'lenta' }];
  const msg = whatsapp.buildWhatsAppSetlistMessage(
    { ...service, type: 'event', items: [{ songId: 's1', key: 'C', leadVocal: 'Juli' }] },
    songs
  );
  assert.match(msg, /1\. \*Te doy gloria\* \(Marcos Witt\) · Tono \*C\* · 🎤 \*Juli\*/);
  assert.doesNotMatch(msg, /Canciones del domingo/);
});
