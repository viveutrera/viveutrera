import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import sample from '../public/demo/guide.json';
import { Guide } from '../src/Guide';
import type { GuideContent } from '../src/content';

function renderGuide(url = '/') {
  render(<MemoryRouter initialEntries={[url]}><Guide /></MemoryRouter>);
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('VITE_ACOGIDA_SUPABASE_URL', '');
  vi.stubEnv('VITE_ACOGIDA_SUPABASE_PUBLIC_KEY', '');
  const content = structuredClone(sample);
  content.locations[0].audios.push({
    id: 'arabic-fixture',
    language: 'ar',
    title: 'Audio de prueba',
    path: 'demo/arabic-test.mp3',
  });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => content,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('shows the public name, language selector, search and offline footer', async () => {
  renderGuide();
  await screen.findByRole('combobox', { name: 'Seleccionar idioma' });
  const header = within(screen.getByRole('banner'));
  expect(header.getByRole('link', { name: 'Vive Utrera Acoge' }).querySelector('.brand-cross')).toBeTruthy();
  const language = header.getByRole('combobox', { name: 'Seleccionar idioma' });
  const admin = header.getByRole('link', { name: 'Administración' });
  expect(admin.getAttribute('href')).toBe('/acogida/admin/');
  expect(language.closest('label')?.previousElementSibling).toBe(admin);
  expect(header.queryByRole('link', { name: 'Acceso sin conexión' })).toBeNull();
  expect(screen.getByRole('searchbox', { name: 'Busca un servicio' }).getAttribute('placeholder')).toBe('Busca un servicio');
  expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Acceso sin conexión' })).toBeTruthy();
});

it('muestra los doce símbolos de Tabler y reutiliza el de cada categoría en sus fichas', async () => {
  const content = structuredClone(sample);
  const extra = [
    ['Farmacias', 'farmacias', '', 'pill'],
    ['Ayuda y apoyo social', 'ayudaasistencia', '', 'heart-handshake'],
    ['Seguridad y emergencias', 'seguridad-y-emergencias', '', 'urgent'],
    ['Educación e idiomas', 'educacion-e-idiomas', '', 'school'],
    ['Empleo y formación', 'empleo-y-formacion', '', 'briefcase'],
    ['Necesidades básicas', 'tiendas', 'basics', 'shopping-cart'],
    ['Vivienda y alojamiento', 'vivienda-y-alojamiento', '', 'home'],
    ['Cultura, ocio e integración', 'cultura-ocio-e-integracion', '', 'users-group'],
    ['Comunicación y conectividad', 'comunicacion-y-conectividad', '', 'wifi'],
  ];
  content.categories.push(...extra.map(([name, id, icon]) => ({ id, icon, names: { es: name, en: name } })));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => content }));
  renderGuide();
  await screen.findByRole('link', { name: 'Farmacias' });
  for (const [name, glyph] of [
    ['Salud', 'stethoscope'], ['Transporte', 'bus'], ['Servicios públicos', 'building-bank'],
    ...extra.map(([name, , , icon]) => [name, icon]),
  ]) {
    expect(screen.getByRole('link', { name }).querySelector('svg.tabler-icon-' + glyph)).toBeTruthy();
  }

  fireEvent.click(screen.getByRole('link', { name: 'Servicios públicos' }));
  expect(screen.getByRole('link', { name: /Oficina de acogida/ }).querySelector('svg.tabler-icon-building-bank')).toBeTruthy();
});

it('keeps a featured listing available in its category and finds it by search', async () => {
  renderGuide();
  const featured = await screen.findByRole('heading', { name: 'Servicios destacados' });
  expect(within(featured.closest('section')!).getByRole('link', { name: /Oficina de acogida/ })).toBeTruthy();

  fireEvent.click(screen.getByRole('link', { name: 'Servicios públicos' }));
  expect(screen.getByRole('link', { name: /Oficina de acogida/ })).toBeTruthy();

  fireEvent.click(screen.getByRole('link', { name: 'Volver a la guía' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'estacion' } });
  expect(screen.getByRole('link', { name: 'Estación de tren' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: /Oficina de acogida/ })).toBeNull();
});

it.each([
  ['/?categoria=servicios', '/?categoria=servicios'],
  ['/', '/'],
])('vuelve al listado de origen al abrir una ficha desde %s', async (start, expected) => {
  renderGuide(start);
  fireEvent.click(await screen.findByRole('link', { name: /Oficina de acogida/ }));
  expect(await screen.findByRole('heading', { name: 'Oficina de acogida', level: 1 })).toBeTruthy();
  const back = screen.getByRole('link', { name: 'Volver a la guía' });
  expect(back.getAttribute('href')).toBe(expected);
  fireEvent.click(back);
  if (expected.includes('categoria')) {
    expect(screen.getByRole('heading', { name: 'Servicios públicos', level: 1 })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Oficina de acogida/ })).toBeTruthy();
  } else {
    expect(screen.getByRole('searchbox')).toBeTruthy();
  }
});

it('prefers the selected audio-only language, keeps written content in Spanish and remembers the preference', async () => {
  renderGuide('/?lugar=oficina-de-acogida');
  await screen.findByRole('heading', { level: 1, name: 'Oficina de acogida' });

  fireEvent.change(screen.getByLabelText('Seleccionar idioma'), { target: { value: 'ar' } });
  expect(document.documentElement.lang).toBe('es');
  expect(screen.getByText('Texto disponible en Español')).toBeTruthy();
  expect((screen.getByLabelText('Idioma del audio') as HTMLSelectElement).value).toBe('ar');
  const player = screen.getByLabelText('Audio de prueba') as HTMLAudioElement;
  expect(player.getAttribute('src')).toMatch(/\/acogida\/demo\/arabic-test\.mp3$/);
  expect(player.autoplay).toBe(false);
  expect(player.controls).toBe(false);
  expect(screen.getByRole('heading', { name: 'Audio de prueba' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Escuchar' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Detener' })).toBeTruthy();
  Object.defineProperty(player, 'duration', { value: 72 });
  fireEvent.durationChange(player);
  fireEvent.change(screen.getByRole('slider', { name: 'Posición del audio' }), { target: { value: '30' } });
  expect(player.currentTime).toBe(30);
  expect(localStorage.getItem('vive-utrera-acogida-language')).toBe('ar');

  fireEvent.change(screen.getByLabelText('Idioma del audio'), { target: { value: 'en' } });
  expect(screen.getByLabelText('About the welcome office')).toBeTruthy();
  expect(localStorage.getItem('vive-utrera-acogida-language')).toBe('ar');
});

it('carga el catálogo remoto y solo convierte direcciones web válidas en enlaces', async () => {
  vi.stubEnv('VITE_ACOGIDA_SUPABASE_URL', 'https://acogida.example');
  vi.stubEnv('VITE_ACOGIDA_SUPABASE_PUBLIC_KEY', 'public-test-key');
  const content = structuredClone(sample);
  Object.assign(content.locations[0], {
    address: 'Calle de prueba, 10',
    imagePath: '/media/acogida/images/prueba.jpg',
    latitude: 37.1763739338085,
    longitude: -5.784843619037251,
    phone: '+34 955 000 000',
    website: 'javascript:alert(1)',
  });
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => content });
  vi.stubGlobal('fetch', request);

  renderGuide('/?lugar=oficina-de-acogida');
  await screen.findByRole('heading', { level: 1, name: 'Oficina de acogida' });
  expect(request).toHaveBeenCalledWith(
    new URL('https://acogida.example/rest/v1/rpc/acogida_public_guide'),
    expect.objectContaining({ headers: { apikey: 'public-test-key' } }),
  );
  expect(screen.getByText('Calle de prueba, 10')).toBeTruthy();
  const call = screen.getByRole('link', { name: /Llamar/ });
  expect(call.getAttribute('href')).toBe('tel:+34955000000');
  expect(call.querySelector('svg')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1, name: 'Oficina de acogida' }).parentElement?.querySelector('img')).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Datos del servicio' })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Ver en el mapa' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Sitio web' })).toBeNull();
  const maps = new URL(screen.getByRole('link', { name: 'Ver en el mapa' }).getAttribute('href')!);
  expect(maps.origin + maps.pathname).toBe('https://www.google.com/maps/search/');
  expect(maps.searchParams.get('api')).toBe('1');
  expect(maps.searchParams.get('query')).toBe('37.1763739338085,-5.784843619037251');
  expect(screen.queryByText(/Versión de demostración/)).toBeNull();
});

it('muestra un error si Supabase falla en lugar de cargar las fichas de demostración', async () => {
  vi.stubEnv('VITE_ACOGIDA_SUPABASE_URL', 'https://acogida.example');
  vi.stubEnv('VITE_ACOGIDA_SUPABASE_PUBLIC_KEY', 'public-test-key');
  const request = vi.fn().mockResolvedValue({ ok: false });
  vi.stubGlobal('fetch', request);

  renderGuide();
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('link', { name: /Oficina de acogida/ })).toBeNull();
});

it('comprueba el catálogo de nuevo al volver a la ventana', async () => {
  const clock = vi.spyOn(Date, 'now');
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  clock.mockReturnValue(1000);
  const original = structuredClone(sample);
  const updated = structuredClone(sample);
  updated.messages.es['home.featured'] = 'Servicios actualizados';
  const request = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => original })
    .mockResolvedValueOnce({ ok: true, json: async () => updated });
  vi.stubGlobal('fetch', request);

  try {
    renderGuide();
    await screen.findByRole('heading', { name: original.messages.es['home.featured'] });
    clock.mockReturnValue(2200);
    fireEvent(window, new Event('focus'));
    await screen.findByRole('heading', { name: 'Servicios actualizados' });
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    clock.mockRestore();
    visibility.mockRestore();
  }
});

it('ofrece controles para reproducir, pausar, reanudar y detener el audio', async () => {
  renderGuide('/?lugar=oficina-de-acogida');
  const play = await screen.findByRole('button', { name: 'Reproducir' });
  expect(play.classList.contains('audio-primary')).toBe(true);
  const audio = screen.getByLabelText('Oficina de acogida') as HTMLAudioElement;
  expect(audio.controls).toBe(false);

  let paused = true;
  vi.spyOn(audio, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(audio, 'play').mockImplementation(async () => {
    paused = false;
    fireEvent.play(audio);
  });
  vi.spyOn(audio, 'pause').mockImplementation(() => {
    paused = true;
    fireEvent.pause(audio);
  });

  try {
    fireEvent.click(play);
    const pause = screen.getByRole('button', { name: 'Pausar' });
    audio.currentTime = 3;
    fireEvent.click(pause);
    fireEvent.click(screen.getByRole('button', { name: 'Reanudar' }));
    expect(screen.getByRole('button', { name: 'Pausar' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Detener' }));
    expect(audio.currentTime).toBe(0);
    expect(screen.getByRole('button', { name: 'Reproducir' })).toBeTruthy();
  } finally {
    vi.restoreAllMocks();
  }
});


it('abre la instalación del navegador tras entrar en Acceso sin conexión', async () => {
  const agent = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Android Chrome');
  try {
    renderGuide();
    await screen.findByRole('heading', { name: 'Servicios destacados' });
    const prompt = vi.fn().mockResolvedValue({ outcome: 'accepted' });
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
    fireEvent(window, event);
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole('button', { name: 'Instalar aplicación' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Acceso sin conexión' }));
    const button = await screen.findByRole('button', { name: 'Instalar aplicación' });
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Instalar aplicación' })).toBeNull());
    expect(prompt).toHaveBeenCalledTimes(1);
  } finally {
    agent.mockRestore();
  }
});

it.each([
  ['iPhone Safari', 'Activa Abrir como app web'],
  ['Android Chrome', 'Instalar y crear acceso directo'],
])('muestra instrucciones cuando el navegador no abre el aviso en %s', async (platform, help) => {
  const agent = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(platform);
  try {
    renderGuide('/?sin-conexion=1');
    await screen.findByRole('combobox', { name: 'Seleccionar idioma' });
    const button = screen.getByRole('button', { name: 'Instalar aplicación' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-expanded')).toBe('true'));
    const instructions = document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(instructions.textContent).toContain(help);
    expect(instructions.hidden).toBe(false);
  } finally {
    agent.mockRestore();
  }
});


function nearbyCatalogue() {
  const content: GuideContent = structuredClone(sample);
  content.locations = [
    ['Lejos', 'servicios', 37.09],
    ['Otra categoría', 'salud', 37.001],
    ['Tercera', 'servicios', 37.04],
    ['Primera', 'servicios', 37.02],
    ['Segunda', 'servicios', 37.03],
    ['Cuarta', 'servicios', 37.05],
    ['Sin coordenadas', 'servicios', null],
  ].map(([name, categoryId, latitude], index) => ({
    id: 'nearby-fixture-' + index, featured: false, audios: [], categoryId: String(categoryId),
    latitude: typeof latitude === 'number' ? latitude : null, longitude: latitude == null ? null : -5,
    translations: { es: { name: String(name), description: '', status: 'published' } },
  }));
  return content;
}

function mockGeolocation(getCurrentPosition: (success: PositionCallback, error: PositionErrorCallback) => void) {
  const locate = vi.fn(getCurrentPosition);
  vi.stubGlobal('navigator', new Proxy(navigator, {
    get: (target, key) => key === 'geolocation' ? { getCurrentPosition: locate } : Reflect.get(target, key, target),
  }));
  return locate;
}

it.each([
  ['/', ['Otra categoría', 'Primera', 'Segunda', 'Tercera']],
  ['/?categoria=servicios', ['Primera', 'Segunda', 'Tercera', 'Cuarta']],
])('muestra hasta cuatro localizaciones ordenadas por cercanía desde %s', async (url, results) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => nearbyCatalogue() }));
  const locate = mockGeolocation((success) => success({ coords: { latitude: 37, longitude: -5 } } as GeolocationPosition));
  renderGuide(url);
  await screen.findByRole('combobox', { name: 'Seleccionar idioma' });
  expect(locate).not.toHaveBeenCalled();

  fireEvent.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Cerca de mí' }));
  const main = within(screen.getByRole('main'));
  expect(await main.findByRole('heading', { name: 'Cerca de mí' })).toBeTruthy();
  expect(main.getAllByRole('listitem').map((item) => item.textContent)).toEqual(results);
  expect(locate).toHaveBeenCalledTimes(1);

  fireEvent.click(main.getByRole('link', { name: 'Volver a la guía' }));
  if (url.includes('categoria')) {
    expect(main.getByRole('heading', { name: 'Servicios públicos' })).toBeTruthy();
  } else {
    expect(main.getByRole('searchbox')).toBeTruthy();
  }
});

it('usa el texto de interfaz configurado y permite reintentar si se deniega la ubicación', async () => {
  const content = nearbyCatalogue();
  content.messages.es['nearby.title'] = 'A mi alrededor';
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => content }));
  const locate = mockGeolocation((success) => success({ coords: { latitude: 37, longitude: -5 } } as GeolocationPosition));
  locate.mockImplementationOnce((...[, failure]) => failure({ code: 1 } as GeolocationPositionError));
  renderGuide();
  await screen.findByRole('combobox', { name: 'Seleccionar idioma' });
  const footer = within(screen.getByRole('contentinfo'));
  fireEvent.click(footer.getByRole('link', { name: 'A mi alrededor' }));
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('Permite el acceso'));
  fireEvent.click(screen.getByRole('button', { name: 'Volver a intentar' }));
  expect(await screen.findByRole('link', { name: 'Primera' })).toBeTruthy();
  expect(locate).toHaveBeenCalledTimes(2);
});

it('muestra un aviso y no pide permiso cuando la categoría no tiene coordenadas', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => nearbyCatalogue() }));
  const locate = mockGeolocation(vi.fn());
  renderGuide('/?categoria=transporte');
  await screen.findByRole('combobox', { name: 'Seleccionar idioma' });
  fireEvent.click(screen.getByRole('link', { name: 'Cerca de mí' }));
  expect(await screen.findByText('No hay localizaciones con coordenadas disponibles.')).toBeTruthy();
  expect(locate).not.toHaveBeenCalled();
});
