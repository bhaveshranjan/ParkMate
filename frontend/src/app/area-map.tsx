'use client';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import s from './tools.module.css';
export type Point = { lat: number; lng: number };
export type Pin = Point & { label: string; id: string };
export function AreaMap({
  pins,
  onPick,
  onSelect,
}: {
  pins: Pin[];
  onPick?: (p: Point) => void;
  onSelect?: (id: string) => void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const [issue, setIssue] = useState('');
  const callbacks = useRef({ onPick, onSelect });
  useEffect(() => {
    callbacks.current = { onPick, onSelect };
  }, [onPick, onSelect]);
  const key = JSON.stringify(pins);
  useEffect(() => {
    let cancelled = false;
    void import('leaflet')
      .then((L) => {
        if (cancelled || !target.current) return;
        const points: Pin[] = JSON.parse(key);
        const instance = L.map(target.current, {
          scrollWheelZoom: false,
        }).setView([12.97, 77.59], 12);
        map.current = instance;
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        })
          .on('tileerror', () =>
            setIssue(
              'Map tiles unavailable. Use the listing details or coordinates below.',
            ),
          )
          .addTo(instance);
        const group = L.featureGroup().addTo(instance);
        for (const p of points) {
          const label = document.createElement('span');
          label.textContent = p.label;
          L.circleMarker([p.lat, p.lng], {
            radius: 12,
            weight: 3,
            color: '#fff',
            fillColor: '#174e39',
            fillOpacity: 1,
          })
            .bindTooltip(label, {
              permanent: true,
              direction: 'top',
              offset: [0, -10],
              className: s.pin,
            })
            .on('click', () => callbacks.current.onSelect?.(p.id))
            .addTo(group);
        }
        if (points.length)
          instance.fitBounds(group.getBounds(), {
            padding: [40, 40],
            maxZoom: callbacks.current.onPick ? 16 : 14,
          });
        if (callbacks.current.onPick)
          instance.on('click', (e) => callbacks.current.onPick?.(e.latlng));
      })
      .catch(() => setIssue('Map unavailable. Use the fields below.'));
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [key]);
  return (
    <div>
      <div
        className={s.map}
        ref={target}
        aria-label={
          onPick ? 'Tap to place the entrance pin' : 'Approximate parking areas'
        }
      />
      {issue && <small role="status">{issue}</small>}
      {onPick && (
        <button
          type="button"
          onClick={() => {
            const p = map.current?.getCenter();
            if (p) onPick(p);
          }}
        >
          Use map centre
        </button>
      )}
    </div>
  );
}
