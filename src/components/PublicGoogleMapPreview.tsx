/// <reference types="google.maps" />
import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin } from 'lucide-react';
import { formatBdt } from '../shared/bangladesh';

export interface PublicMapPinItem {
  key: string;
  kind: 'ambulance' | 'hospital' | 'pharmacy' | 'shelter';
  title: string;
  subtitle: string;
  meta: string;
  priceLabel: string;
  lat: number;
  lng: number;
  imageUrl?: string | null;
  phone?: string;
}

const DIVISION_CENTERS: Record<string, { lat: number; lng: number; zoom: number }> = {
  All: { lat: 23.777, lng: 90.38, zoom: 7 },
  Dhaka: { lat: 23.765, lng: 90.39, zoom: 12 },
  Chattogram: { lat: 22.356, lng: 91.82, zoom: 12 },
  Sylhet: { lat: 24.896, lng: 91.87, zoom: 13 },
  Rajshahi: { lat: 24.372, lng: 88.59, zoom: 13 },
  Khulna: { lat: 22.826, lng: 89.54, zoom: 13 },
  Barishal: { lat: 22.695, lng: 90.355, zoom: 13 },
  Rangpur: { lat: 25.758, lng: 89.235, zoom: 13 },
  Mymensingh: { lat: 24.745, lng: 90.408, zoom: 13 },
};

function DivisionCameraController({
  division,
  focusedPin,
}: {
  division: string;
  focusedPin: PublicMapPinItem | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (focusedPin) {
      map.panTo({ lat: focusedPin.lat, lng: focusedPin.lng });
      map.setZoom(14);
      return;
    }
    const target = DIVISION_CENTERS[division] || DIVISION_CENTERS.All;
    map.panTo({ lat: target.lat, lng: target.lng });
    map.setZoom(target.zoom);
  }, [map, division, focusedPin]);

  return null;
}

function PreviewMarker({
  item,
  selected,
  onSelect,
  onClose,
}: {
  item: PublicMapPinItem;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const palette =
    item.kind === 'ambulance'
      ? { bg: '#dc2626', border: '#ffffff', glyph: 'A' }
      : item.kind === 'hospital'
        ? { bg: '#0284c7', border: '#ffffff', glyph: 'H' }
        : item.kind === 'pharmacy'
          ? { bg: '#0f766e', border: '#ffffff', glyph: 'Rx' }
          : { bg: '#059669', border: '#ffffff', glyph: 'S' };

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: item.lat, lng: item.lng }}
        title={item.title}
        onClick={onSelect}
      >
        <Pin
          background={palette.bg}
          borderColor={palette.border}
          glyphColor="#ffffff"
          scale={selected ? 1.25 : 0.95}
        >
          <span className="text-[10px] font-bold leading-none">{palette.glyph}</span>
        </Pin>
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={250} onCloseClick={onClose}>
          <div className="text-xs text-slate-900 space-y-1.5 p-0.5">
            {item.imageUrl && (
              <img
                src={item.imageUrl}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-24 object-cover rounded border border-slate-200"
              />
            )}
            <p className="font-bold leading-snug">{item.title}</p>
            <p className="text-[11px] text-slate-600">{item.subtitle}</p>
            <p className="font-mono text-[11px] text-slate-700">{item.meta}</p>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <span className="font-mono font-semibold text-[#006A4E]">{item.priceLabel}</span>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
              >
                Open Maps
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function PublicGoogleMapPreview({
  lang,
  division,
  items,
}: {
  lang: 'en' | 'bn';
  division: string;
  items: PublicMapPinItem[];
}) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [filterKind, setFilterKind] = useState<'all' | 'hospital' | 'pharmacy' | 'ambulance' | 'shelter'>('all');

  const visibleItems = useMemo(() => {
    return items.filter((it) => filterKind === 'all' || it.kind === filterKind);
  }, [items, filterKind]);

  const focusedPin = useMemo(
    () => visibleItems.find((it) => it.key === selectedKey) || null,
    [visibleItems, selectedKey],
  );

  const initialCenter = DIVISION_CENTERS[division] || DIVISION_CENTERS.Dhaka;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
          {(
            [
              ['all', lang === 'bn' ? 'সবগুলো' : 'All Pins'],
              ['hospital', lang === 'bn' ? 'হাসপাতাল (H)' : 'Hospitals (H)'],
              ['pharmacy', lang === 'bn' ? 'ফার্মেসি (Rx)' : 'Pharmacies (Rx)'],
              ['ambulance', lang === 'bn' ? 'অ্যাম্বুলেন্স (A)' : 'Ambulances (A)'],
              ['shelter', lang === 'bn' ? 'আশ্রয় (S)' : 'Shelters (S)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterKind(id)}
              className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                filterKind === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${initialCenter.lat},${initialCenter.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#006A4E] dark:text-emerald-400 hover:underline whitespace-nowrap"
        >
          <MapPin className="w-3.5 h-3.5" />
          {lang === 'bn' ? 'গুগল ম্যাপসে খুলুন' : 'Open in Google Maps'}
        </a>
      </div>

      <div className="w-full h-[320px] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 relative">
        {apiKey ? (
          <APIProvider
            apiKey={apiKey}
            language={lang === 'bn' ? 'bn' : 'en'}
            region="BD"
            libraries={['marker']}
          >
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={{ lat: initialCenter.lat, lng: initialCenter.lng }}
              defaultZoom={initialCenter.zoom}
              gestureHandling="greedy"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
            >
              <DivisionCameraController division={division} focusedPin={focusedPin} />
              {visibleItems.map((item) => (
                <PreviewMarker
                  key={item.key}
                  item={item}
                  selected={selectedKey === item.key}
                  onSelect={() => setSelectedKey(item.key)}
                  onClose={() => setSelectedKey(null)}
                />
              ))}
            </GoogleMap>
          </APIProvider>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-xs text-slate-500 space-y-2">
            <MapPin className="w-6 h-6 text-[#006A4E]" />
            <p>
              {lang === 'bn'
                ? 'গুগল ম্যাপস কী সক্রিয় হলে এখানে বাংলাদেশের লাইভ ম্যাপ দেখা যাবে।'
                : 'Google Maps live view requires a configured API key. Directory & Taka estimates remain active.'}
            </p>
            <p className="font-mono text-[11px]">
              Sample reference: {formatBdt(1200)} base · {visibleItems.length} Bangladesh coordinates ready
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
