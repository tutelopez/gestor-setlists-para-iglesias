import type { ServicePlan, Song, SongProposal, UserProfile, WorshipGroup } from '../types';
import { getUpcomingSundays } from './dates';

export const SUPERADMIN_EMAIL =
  (import.meta.env.VITE_SUPERADMIN_EMAIL as string | undefined)?.trim().toLowerCase() ||
  'superadmin@puertadelcielo.org';

export function buildSeedData() {
  const sundays = getUpcomingSundays(6);
  const nextSunday = sundays[0];
  const secondSunday = sundays[1];
  const now = new Date().toISOString();

  const users: UserProfile[] = [
    {
      uid: 'demo-superadmin',
      email: SUPERADMIN_EMAIL,
      displayName: 'Superadmin IPC',
      role: 'superadmin',
      status: 'approved',
      instrument: 'Dirección General',
      groupIds: ['grp-domingo', 'grp-jovenes'],
      createdAt: now,
    },
    {
      uid: 'demo-admin',
      email: 'lider@puertadelcielo.org',
      displayName: 'Líder de Alabanza',
      role: 'admin',
      status: 'approved',
      instrument: 'Piano / Dirección',
      groupIds: ['grp-domingo', 'grp-jovenes'],
      createdAt: now,
    },
    {
      uid: 'demo-musician',
      email: 'musico@puertadelcielo.org',
      displayName: 'Mateo (Guitarra)',
      role: 'musician',
      status: 'approved',
      instrument: 'Guitarra eléctrica',
      groupIds: ['grp-domingo'],
      createdAt: now,
    },
    {
      uid: 'demo-pending',
      email: 'sofia.voz@gmail.com',
      displayName: 'Sofía Martínez',
      role: 'musician',
      status: 'pending',
      instrument: 'Voz de apoyo',
      groupIds: [],
      requestedGroupId: 'grp-domingo',
      createdAt: now,
    },
  ];

  const groups: WorshipGroup[] = [
    {
      id: 'grp-domingo',
      name: 'Alabanza Domingos',
      description: 'Equipo principal para los cultos dominicales de Iglesia Puerta del Cielo.',
      churchName: 'Iglesia Puerta del Cielo',
      adminId: 'demo-admin',
      memberIds: ['demo-superadmin', 'demo-admin', 'demo-musician'],
      createdAt: now,
    },
    {
      id: 'grp-jovenes',
      name: 'Alabanza Jóvenes',
      description: 'Repertorio contemporáneo para reuniones de jóvenes y vigilias.',
      churchName: 'Iglesia Puerta del Cielo',
      adminId: 'demo-admin',
      memberIds: ['demo-superadmin', 'demo-admin'],
      createdAt: now,
    },
  ];

  const songs: Song[] = [
    {
      id: 'song-1',
      groupId: 'grp-domingo',
      title: 'Cuan Grande Es Dios',
      artist: 'En Espíritu y En Verdad',
      originalKey: 'G',
      tempo: 'lenta',
      bpm: 74,
      youtubeUrl: 'https://www.youtube.com/results?search_query=Cuan+Grande+Es+Dios+En+Espiritu+y+En+Verdad',
      timesPlayed: 4,
      lastPlayedAt: '2026-11-29',
      createdBy: 'demo-admin',
      updatedAt: now,
      lyricsChords: `[Intro]
G   Em7   C2   D

[Verso 1]
G                 Em7
El esplendor de un Rey, vestido en majestad
C2                        D
La tierra alegre está, la tierra alegre está
G                  Em7
Cubierto está de luz, venció la oscuridad
C2                        D
Y tiembla a su voz, tiembla a su voz

[Coro]
G                     Em7
Cuán grande es Dios, cántale cuán grande es Dios
C2                    D          G
Y todos lo verán, cuán grande es Dios

[Puente]
G                      Em7
Nombre sobre todo es, Tú eres digno de alabar
C2                   D          G
Y mi ser dirá, cuán grande es Dios`,
    },
    {
      id: 'song-2',
      groupId: 'grp-domingo',
      title: 'Way Maker (Aquí Estás)',
      artist: 'Sinach / Priscilla Bueno',
      originalKey: 'E',
      tempo: 'lenta',
      bpm: 68,
      youtubeUrl: 'https://www.youtube.com/results?search_query=Aqui+Estas+Way+Maker+espanol',
      timesPlayed: 3,
      lastPlayedAt: '2026-12-06',
      createdBy: 'demo-admin',
      updatedAt: now,
      lyricsChords: `[Intro]
A   E   B   C#m7

[Verso 1]
A                      E
Aquí estás, te vemos mover
B                      C#m7
Te adoraré, te adoraré
A                      E
Aquí estás, obrando en mí
B                      C#m7
Te adoraré, te adoraré

[Coro]
A                          E
Milagroso, abres camino, cumples promesas
B                          C#m7
Luz en tinieblas, mi Dios, así eres Tú

[Puente]
A                     E
Aunque no pueda ver, estás obrando
B                     C#m7
Aunque no pueda ver, estás obrando
A                       E
Siempre estás, siempre estás obrando
B                       C#m7
Siempre estás, siempre estás obrando`,
    },
    {
      id: 'song-3',
      groupId: 'grp-domingo',
      title: 'Libre Soy',
      artist: 'Barak',
      originalKey: 'D',
      tempo: 'rapida',
      bpm: 128,
      youtubeUrl: 'https://www.youtube.com/results?search_query=Libre+Soy+Barak',
      timesPlayed: 2,
      lastPlayedAt: '2026-11-15',
      createdBy: 'demo-admin',
      updatedAt: now,
      lyricsChords: `[Intro]
Bm   G   D   A

[Verso 1]
Bm                 G
Por tu sangre hoy tengo libertad
D                  A
Las cadenas rotas ya están
Bm                 G
En tu presencia puedo celebrar
D                  A
Tu victoria hoy voy a cantar

[Coro]
D                  A
Libre soy, libre soy
Bm                 G
Tu gracia me rescató
D                  A
Danzaré, cantaré
Bm                 G
Porque Cristo me liberó`,
    },
    {
      id: 'song-4',
      groupId: 'grp-domingo',
      title: 'Digno',
      artist: 'Marcos Brunet',
      originalKey: 'C',
      tempo: 'lenta',
      bpm: 70,
      youtubeUrl: 'https://www.youtube.com/results?search_query=Digno+Marcos+Brunet',
      timesPlayed: 1,
      lastPlayedAt: '2026-10-25',
      createdBy: 'demo-admin',
      updatedAt: now,
      lyricsChords: `[Intro]
C   F   Am7   G

[Verso 1]
C                    F
No tengo nada para ofrecer
Am7                  G
Nada que te pueda sorprender
C                    F
Solo un corazón quebrantado
Am7                  G
Una y otra vez

[Coro]
F          G          Am7
Digno, eternamente digno
F          G          C
Impresionante y digno, solo ante Ti yo me inclino`,
    },
    {
      id: 'song-5',
      groupId: 'grp-domingo',
      title: 'Al Que Está Sentado En El Trono',
      artist: 'Marcos Brunet',
      originalKey: 'A',
      tempo: 'rapida',
      bpm: 118,
      youtubeUrl: 'https://www.youtube.com/results?search_query=Al+Que+Esta+Sentado+En+El+Trono+Marcos+Brunet',
      timesPlayed: 0,
      createdBy: 'demo-admin',
      updatedAt: now,
      lyricsChords: `[Intro]
A   F#m7   D   E

[Verso 1]
A                      F#m7
Quiero conocerte cada día más a Ti
D                      E
Entrar en tu presencia y adorar
A                      F#m7
Revélanos tu gloria, deseamos ir mucho más en Ti
D                      E
Queremos tu presencia, Jesús

[Coro]
A                          F#m7
Al que está sentado en el trono
D                          E
Al que vive para siempre y siempre
A                          F#m7
Sea la gloria, sea la honra y el poder
D                          E
Sea la gloria, sea la honra y el poder`,
    },
  ];

  const services: ServicePlan[] = [
    {
      id: `grp-domingo_${nextSunday}`,
      groupId: 'grp-domingo',
      date: nextSunday,
      title: 'Culto Dominical · Iglesia Puerta del Cielo',
      notes: 'Ensayo general sábado 18:30 hs. Llegar 30 min antes para prueba de sonido.',
      items: [
        { songId: 'song-3', key: 'D', notes: 'Inicio con energía' },
        { songId: 'song-5', key: 'A', notes: 'Enganchar desde el coro' },
        { songId: 'song-1', key: 'G', notes: 'Ministración' },
        { songId: 'song-2', key: 'E', notes: 'Cierre en adoración' },
      ],
      crew: {
        Piano: 'Líder de Alabanza',
        Bajo: 'Lucas',
        'Guitarra eléctrica': 'Mateo',
        'Guitarra acústica': 'Daniel',
        Batería: 'Esteban',
        'Voz principal': 'Camila',
        'Voz de apoyo': 'Valentina',
        'Segunda voz de apoyo': '—',
      },
      updatedAt: now,
    },
    {
      id: `grp-domingo_${secondSunday}`,
      groupId: 'grp-domingo',
      date: secondSunday,
      title: 'Culto Dominical · Santa Cena',
      notes: 'Definir repertorio final el jueves.',
      items: [
        { songId: 'song-4', key: 'C', notes: 'Momento de Santa Cena' },
      ],
      crew: {
        Piano: 'Líder de Alabanza',
        Bajo: '—',
        'Guitarra eléctrica': 'Mateo',
        'Guitarra acústica': '—',
        Batería: '—',
        'Voz principal': '—',
        'Voz de apoyo': '—',
        'Segunda voz de apoyo': '—',
      },
      updatedAt: now,
    },
  ];

  const proposals: SongProposal[] = [
    {
      id: 'prop-1',
      groupId: 'grp-domingo',
      targetServiceDate: nextSunday,
      songId: 'song-4',
      title: 'Digno',
      artist: 'Marcos Brunet',
      suggestedKey: 'C',
      tempo: 'lenta',
      youtubeUrl: 'https://www.youtube.com/results?search_query=Digno+Marcos+Brunet',
      note: 'Quedaría increíble para el cierre de oración este domingo.',
      proposedByUid: 'demo-musician',
      proposedByName: 'Mateo (Guitarra)',
      status: 'pending',
      createdAt: now,
    },
    {
      id: 'prop-2',
      groupId: 'grp-domingo',
      targetServiceDate: nextSunday,
      title: 'La Bondad de Dios',
      artist: 'Bethel Music / En Espíritu y En Verdad',
      suggestedKey: 'A',
      tempo: 'lenta',
      youtubeUrl: 'https://www.youtube.com/results?search_query=La+Bondad+de+Dios+Bethel',
      note: 'Propuesta nueva para agregar al repertorio y tocarla en el próximo culto.',
      proposedByUid: 'demo-musician',
      proposedByName: 'Mateo (Guitarra)',
      status: 'pending',
      createdAt: now,
    },
  ];

  return { users, groups, songs, services, proposals };
}
