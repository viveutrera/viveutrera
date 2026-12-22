/*! Tabler Icons
MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

import {
  IconBriefcase, IconBuildingBank, IconBus, IconHeartHandshake, IconHome, IconMapPin,
  IconPill, IconSchool, IconShoppingCart, IconStethoscope, IconUrgent, IconUsersGroup, IconWifi,
} from '@tabler/icons-react';

const icons = [
  { value: 'pharmacy', label: 'Farmacia', glyph: IconPill, aliases: ['pill', 'farmacia', 'farmacias', 'pharmacies'] },
  { value: 'health', label: 'Salud', glyph: IconStethoscope, aliases: ['stethoscope', 'salud', 'sanidad'] },
  { value: 'services', label: 'Servicios', glyph: IconBuildingBank, aliases: ['building-bank', 'servicios', 'serviciospublicos', 'servicios-publicos', 'servicios-publicos-y-tramites'] },
  { value: 'social', label: 'Ayuda social', glyph: IconHeartHandshake, aliases: ['heart-handshake', 'ayuda-social', 'ayudaasistencia', 'ayuda-asistencia', 'ayuda-y-asistencia', 'ayuda-y-apoyo-social'] },
  { value: 'safety', label: 'Seguridad', glyph: IconUrgent, aliases: ['urgent', 'seguridad', 'emergencias', 'seguridad-y-emergencias'] },
  { value: 'transit', label: 'Transporte', glyph: IconBus, aliases: ['bus', 'transporte', 'transport', 'transporte-y-movilidad'] },
  { value: 'education', label: 'Educación', glyph: IconSchool, aliases: ['school', 'educacion', 'educacion-e-idiomas'] },
  { value: 'employment', label: 'Empleo', glyph: IconBriefcase, aliases: ['briefcase', 'empleo', 'empleo-y-formacion'] },
  { value: 'basics', label: 'Básicas', glyph: IconShoppingCart, aliases: ['shopping-cart', 'basicas', 'necesidades-basicas', 'shopping', 'compras', 'comercios'] },
  { value: 'housing', label: 'Vivienda', glyph: IconHome, aliases: ['home', 'vivienda', 'vivienda-y-alojamiento'] },
  { value: 'culture', label: 'Cultura', glyph: IconUsersGroup, aliases: ['users-group', 'cultura', 'cultura-ocio-e-integracion'] },
  { value: 'connectivity', label: 'Comunicación', glyph: IconWifi, aliases: ['wifi', 'comunicacion', 'comunicacion-y-conectividad'] },
];

export const categoryIconOptions = icons.map(({ value, label }) => ({ value, label }));

export function configuredCategoryIcon(key?: string | null) {
  return key ? icons.find(({ value, aliases }) => key === value || aliases.includes(key)) : undefined;
}

export function categoryIcon(icon?: string | null, slug?: string | null) {
  return configuredCategoryIcon(icon) ?? configuredCategoryIcon(slug) ?? { value: 'other', glyph: IconMapPin };
}
