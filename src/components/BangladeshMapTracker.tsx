/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Ambulance,
  Calculator,
  CheckCircle2,
  Compass,
  ExternalLink,
  Navigation,
  Phone,
  Radio,
  Search,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  BANGLADESH_HUBS,
  formatBdt,
  haversineDistanceKm,
} from '../shared/bangladesh';
import type {
  AmbulanceItem,
  DirectoryPayload,
  FareEstimateResult,
  HospitalItem,
  PharmacyItem,
  ShelterItem,
} from '../types/bangladesh';

interface RouteDetails {
  distanceMeters: number;
  durationMillis: number;
}

export interface MapFocusTarget {
  lat: number;
  lng: number;
  label?: string;
  hospitalId?: number;
  pharmacyId?: number;
  shelterId?: number;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function serializeRouteEndpoint(value: google.maps.LatLngLiteral | null): string {
  if (!value) return '';
  return `${value.lat.toFixed(5)},${value.lng.toFixed(5)}`;
}

function MapCameraController({
  target,
}: {
  target: { lat: number; lng: number; zoom: number; nonce: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !target) return;
    map.panTo({ lat: target.lat, lng: target.lng });
    map.setZoom(target.zoom);
  }, [map, target]);

  return null;
}

function BangladeshPlaceSearchBox({
  onSelectPlace,
}: {
  onSelectPlace: (place: { lat: number; lng: number; name: string }) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    const requestKey = `bd:${trimmed}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setSearching(true);
      setSearchError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ['bd'],
        language: 'en',
        region: 'BD',
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions || []);
          setOpen(true);
          setSearching(false);
        })
        .catch(() => {
          if (cancelled) return;
          setSuggestions([]);
          setSearchError('Google Places search unavailable; select a Bangladesh hub instead.');
          setSearching(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed]);

  const handlePickSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      sessionTokenRef.current = null;
      if (place.location) {
        const lat =
          typeof place.location.lat === 'function' ? place.location.lat() : place.location.lat;
        const lng =
          typeof place.location.lng === 'function' ? place.location.lng() : place.location.lng;
        const label =
          place.displayName || place.formattedAddress || prediction.text?.toString() || trimmed;
        onSelectPlace({ lat: Number(lat), lng: Number(lng), name: label });
        setQuery(label);
        setOpen(false);
        setSuggestions([]);
      }
    } catch {
      setSearchError('Unable to fetch place coordinates.');
    }
  };

  return (
    <div className="relative">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder="Search any Bangladesh area, road or landmark on Google Maps..."
          className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-[#006A4E]"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
              setOpen(false);
              setSearchError(null);
            }}
            className="absolute right-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Clear place search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {searchError && (
        <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">{searchError}</p>
      )}

      {open && (searching || suggestions.length > 0) && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg max-h-56 overflow-y-auto">
          {searching && (
            <div className="px-3 py-2 text-xs text-slate-500">Searching Google Maps...</div>
          )}
          {!searching &&
            suggestions.map((s, idx) => {
              const label = s.placePrediction?.text?.toString() || 'Selected place';
              return (
                <button
                  key={`${label}-${idx}`}
                  type="button"
                  onClick={() => void handlePickSuggestion(s)}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 border-b last:border-b-0 border-slate-100 dark:border-slate-800 truncate"
                >
                  {label}
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}

function RouteOverlay({
  origin,
  destination,
  onRouteSummary,
}: {
  origin: google.maps.LatLngLiteral | null;
  destination: google.maps.LatLngLiteral | null;
  onRouteSummary: (details: RouteDetails | null, errText: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const callbackRef = useRef(onRouteSummary);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    callbackRef.current = onRouteSummary;
  });

  const originKey = serializeRouteEndpoint(origin);
  const destinationKey = serializeRouteEndpoint(destination);

  useEffect(() => {
    if (!originKey || !destinationKey || !map || !routesLib) {
      return;
    }

    const requestKey = `${originKey}->${destinationKey}`;
    if (lastKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current!,
        destination: destinationRef.current!,
        travelMode: 'DRIVING' as google.maps.TravelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }: { routes?: google.maps.routes.Route[] }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          callbackRef.current(null, 'No road route returned.');
          return;
        }
        const primaryRoute = routes[0];
        const created = primaryRoute.createPolylines();
        created.forEach((poly: google.maps.Polyline) => {
          poly.setOptions({
            strokeColor: '#dc2626',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          poly.setMap(map);
        });
        polylinesRef.current = created;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        callbackRef.current(
          {
            distanceMeters: primaryRoute.distanceMeters ?? 0,
            durationMillis: primaryRoute.durationMillis ?? 0,
          },
          null,
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        // Latch failed key so HTTP 429/403/400 never loops automatically
        lastKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : 'Route calculation unavailable';
        callbackRef.current(null, msg);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destinationKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function InteractivePin({
  position,
  title,
  background,
  borderColor,
  glyphColor,
  glyphText,
  selected,
  onSelect,
  onClose,
  infoContent,
}: {
  position: google.maps.LatLngLiteral;
  title: string;
  background: string;
  borderColor: string;
  glyphColor: string;
  glyphText: string;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
  infoContent: React.ReactNode;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <>
      <AdvancedMarker ref={markerRef} position={position} title={title} onClick={onSelect}>
        <Pin
          background={background}
          borderColor={borderColor}
          glyphColor={glyphColor}
          scale={selected ? 1.25 : 1}
        >
          <span className="text-[10px] font-bold leading-none">{glyphText}</span>
        </Pin>
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={onClose}>
          <div className="text-xs text-slate-900 space-y-1 p-0.5">{infoContent}</div>
        </InfoWindow>
      )}
    </>
  );
}

export function BangladeshMapTracker({
  directory,
  onDirectoryRefresh,
  initialFocus,
  onDispatchCreated,
}: {
  directory: DirectoryPayload;
  onDirectoryRefresh: () => void;
  initialFocus?: MapFocusTarget | null;
  onDispatchCreated?: () => void;
}) {
  const { user, lang } = useAuth();
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const [selectedAmbId, setSelectedAmbId] = useState<number>(
    directory.ambulances[0]?.id || 1,
  );
  const [pickupHubIdx, setPickupHubIdx] = useState<number>(0);
  const [customPickup, setCustomPickup] = useState<{ lat: number; lng: number; name: string } | null>(
    null,
  );
  const [destHospitalId, setDestHospitalId] = useState<number>(
    initialFocus?.hospitalId || directory.hospitals[0]?.id || 1,
  );
  const [waitingHours, setWaitingHours] = useState<number>(0);

  const [showHospitals, setShowHospitals] = useState(true);
  const [showShelters, setShowShelters] = useState(true);
  const [showPharmacies, setShowPharmacies] = useState(true);
  const [showAmbulances, setShowAmbulances] = useState(true);
  const [selectedMarkerKey, setSelectedMarkerKey] = useState<string | null>(null);
  const [cameraTarget, setCameraTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    nonce: number;
  } | null>(null);

  const [routeSummary, setRouteSummary] = useState<RouteDetails | null>(null);
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const [fareEstimate, setFareEstimate] = useState<FareEstimateResult | null>(null);
  const [dispatchStatusMsg, setDispatchStatusMsg] = useState<string | null>(null);
  const [dispatchErrorMsg, setDispatchErrorMsg] = useState<string | null>(null);
  const [sendingSos, setSendingSos] = useState(false);
  const [patientPhone, setPatientPhone] = useState(user?.phone || '+8801711000000');
  const [emergencyCategory, setEmergencyCategory] = useState<
    'CARDIAC' | 'TRAUMA_ACCIDENT' | 'MATERNITY' | 'RESPIRATORY' | 'STROKE' | 'FIRE_DISASTER' | 'OTHER'
  >('CARDIAC');

  // Sync map camera and active InfoWindow when coming from Directory ("Locate on Map")
  useEffect(() => {
    if (!initialFocus) return;
    if (initialFocus.hospitalId) {
      setShowHospitals(true);
      setDestHospitalId(initialFocus.hospitalId);
      setSelectedMarkerKey(`hsp-${initialFocus.hospitalId}`);
    } else if (initialFocus.pharmacyId) {
      setShowPharmacies(true);
      setSelectedMarkerKey(`phm-${initialFocus.pharmacyId}`);
    } else if (initialFocus.shelterId) {
      setShowShelters(true);
      setSelectedMarkerKey(`shl-${initialFocus.shelterId}`);
    }
    setCameraTarget({
      lat: initialFocus.lat,
      lng: initialFocus.lng,
      zoom: 14,
      nonce: Date.now(),
    });
  }, [initialFocus]);

  const selectedAmb = useMemo(
    () =>
      directory.ambulances.find((a) => a.id === selectedAmbId) || directory.ambulances[0],
    [directory.ambulances, selectedAmbId],
  );

  const selectedHospital = useMemo(
    () =>
      directory.hospitals.find((h) => h.id === destHospitalId) || directory.hospitals[0],
    [directory.hospitals, destHospitalId],
  );

  const pickupPoint = useMemo(() => {
    if (customPickup) return customPickup;
    const hub = BANGLADESH_HUBS[pickupHubIdx] || BANGLADESH_HUBS[0];
    return { lat: hub.lat, lng: hub.lng, name: hub.name };
  }, [customPickup, pickupHubIdx]);

  const destinationPoint = useMemo(() => {
    if (initialFocus && !initialFocus.hospitalId && !selectedHospital) {
      return { lat: initialFocus.lat, lng: initialFocus.lng, name: initialFocus.label || 'Destination' };
    }
    if (selectedHospital) {
      return {
        lat: selectedHospital.latitude,
        lng: selectedHospital.longitude,
        name: lang === 'bn' ? selectedHospital.nameBn : selectedHospital.name,
      };
    }
    return { lat: 23.7258, lng: 90.3976, name: 'Dhaka Medical College Hospital' };
  }, [initialFocus, selectedHospital, lang]);

  // Fallback road-adjusted distance when route API isn't loaded yet
  const fallbackDistanceKm = useMemo(() => {
    const straight = haversineDistanceKm(
      pickupPoint.lat,
      pickupPoint.lng,
      destinationPoint.lat,
      destinationPoint.lng,
    );
    return Math.max(1.5, Math.round(straight * 1.35 * 10) / 10);
  }, [pickupPoint, destinationPoint]);

  const activeDistanceKm = routeSummary
    ? Math.max(0.5, Math.round((routeSummary.distanceMeters / 1000) * 10) / 10)
    : fallbackDistanceKm;

  const activeEtaMins = routeSummary
    ? Math.max(3, Math.round(routeSummary.durationMillis / 60000))
    : Math.max(5, Math.round((activeDistanceKm / 26) * 60));

  useEffect(() => {
    if (!selectedAmb) return;
    let cancelled = false;
    (async () => {
      const res = await apiRequest<FareEstimateResult>('/bd/estimate-fare', {
        method: 'POST',
        body: JSON.stringify({
          ambulanceId: selectedAmb.id,
          distanceKm: activeDistanceKm,
          waitingHours,
        }),
      });
      if (!cancelled && res.success && res.data) {
        setFareEstimate(res.data);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedAmb, activeDistanceKm, waitingHours]);

  const handleRouteCallback = useCallback(
    (details: RouteDetails | null, errText: string | null) => {
      setRouteSummary(details);
      setRouteNotice(errText);
    },
    [],
  );

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setDispatchErrorMsg('Browser geolocation is unavailable.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          name: 'My Current GPS Location',
        };
        setCustomPickup(next);
        setCameraTarget({ lat: next.lat, lng: next.lng, zoom: 13, nonce: Date.now() });
      },
      () => {
        setDispatchErrorMsg('Location permission denied. Choose a Bangladesh hub manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const canControlFleetGps = Boolean(
    user?.permissions.includes('location.share_live') ||
      user?.permissions.includes('trip.manage') ||
      user?.permissions.includes('emergency.assign'),
  );

  const handleToggleDriverSharing = async (amb: AmbulanceItem) => {
    const res = await apiRequest<AmbulanceItem>(`/ambulances/${amb.id}/sharing`, {
      method: 'PATCH',
      body: JSON.stringify({ isLiveSharing: !amb.isLiveSharing }),
    });
    if (res.success) {
      onDirectoryRefresh();
    } else {
      setDispatchErrorMsg(res.error?.message || 'Unable to change sharing toggle.');
    }
  };

  const handleSimulateMovement = async (amb: AmbulanceItem) => {
    const deltaLat = (pickupPoint.lat - amb.currentLat) * 0.28 || 0.003;
    const deltaLng = (pickupPoint.lng - amb.currentLng) * 0.28 || 0.003;
    const res = await apiRequest<AmbulanceItem>(`/ambulances/${amb.id}/location`, {
      method: 'POST',
      body: JSON.stringify({
        lat: Number((amb.currentLat + deltaLat).toFixed(6)),
        lng: Number((amb.currentLng + deltaLng).toFixed(6)),
        speedKmh: 42,
      }),
    });
    if (res.success) {
      onDirectoryRefresh();
    } else {
      setDispatchErrorMsg(res.error?.message || 'GPS telemetry rejected.');
    }
  };

  const handleDispatchAmbulance = async () => {
    if (!user || !selectedAmb) return;
    setDispatchErrorMsg(null);
    setDispatchStatusMsg(null);
    setSendingSos(true);
    try {
      const res = await apiRequest<{ trackingCode: string }>('/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          patientName: user.fullName,
          contactPhone: patientPhone || '+8801711000000',
          category: emergencyCategory,
          pickupAddress: pickupPoint.name,
          pickupLat: pickupPoint.lat,
          pickupLng: pickupPoint.lng,
          destinationName: destinationPoint.name,
          destinationLat: destinationPoint.lat,
          destinationLng: destinationPoint.lng,
          ambulanceId: selectedAmb.id,
          hospitalId: selectedHospital?.id,
          estimatedDistanceKm: activeDistanceKm,
          notes: `Estimated Fare: ${formatBdt(fareEstimate?.totalEstimatedBdt || 0)} (${waitingHours}h wait)`,
        }),
      });
      if (!res.success || !res.data) {
        setDispatchErrorMsg(res.error?.message || 'Failed to dispatch ambulance.');
        return;
      }
      setDispatchStatusMsg(
        `SOS Dispatched (${res.data.trackingCode}) · ${selectedAmb.code} assigned to ${destinationPoint.name}.`,
      );
      onDispatchCreated?.();
    } finally {
      setSendingSos(false);
    }
  };

  const googleMapsDirUrl = `https://www.google.com/maps/dir/?api=1&origin=${pickupPoint.lat},${pickupPoint.lng}&destination=${destinationPoint.lat},${destinationPoint.lng}&travelmode=driving`;

  const mapCoreContent = (
    <div className="space-y-6">
      {/* Top Fleet Overview + Generated ICU Ambulance Visual */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? 'গুগল ম্যাপস লাইভ অ্যাম্বুলেন্স ট্র্যাকিং ও স্বচ্ছ ভাড়া'
                  : 'Google Maps Live Ambulance Tracking & BDT Fare'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                {lang === 'bn'
                  ? 'যেকোনো বাংলাদেশ ঠিকানা খুঁজুন, গুগল ম্যাপসে অ্যাম্বুলেন্স-হাসপাতাল-ফার্মেসি পিন দেখুন এবং টাকা (৳) ভাড়া হিসাব করুন।'
                  : 'Search any Bangladesh area on Google Maps, track live verified ambulances, view hospital/pharmacy markers, and calculate Taka (৳) fares.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={googleMapsDirUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#006A4E]" />
                {lang === 'bn' ? 'গুগল ম্যাপসে রুট' : 'Google Maps Route'}
              </a>
              <a
                href="tel:999"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#F42A41] text-white hover:opacity-90 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5" />
                Call 999
              </a>
            </div>
          </div>

          {apiKey && (
            <BangladeshPlaceSearchBox
              onSelectPlace={(place) => {
                setCustomPickup(place);
                setCameraTarget({
                  lat: place.lat,
                  lng: place.lng,
                  zoom: 13,
                  nonce: Date.now(),
                });
              }}
            />
          )}

          {/* Route & Cost Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Pickup Hub (Bangladesh)
              </label>
              <div className="flex gap-1.5">
                <select
                  value={customPickup ? 'custom' : String(pickupHubIdx)}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') {
                      const idx = Number(e.target.value);
                      const hub = BANGLADESH_HUBS[idx];
                      setCustomPickup(null);
                      setPickupHubIdx(idx);
                      if (hub) {
                        setCameraTarget({ lat: hub.lat, lng: hub.lng, zoom: 12, nonce: Date.now() });
                      }
                    }
                  }}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                >
                  {customPickup && (
                    <option value="custom">{customPickup.name}</option>
                  )}
                  {BANGLADESH_HUBS.map((hub, idx) => (
                    <option key={hub.name} value={idx}>
                      {hub.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  title="Use my browser GPS"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <Compass className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Destination Hospital
              </label>
              <select
                value={destHospitalId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setDestHospitalId(id);
                  const found = directory.hospitals.find((h) => h.id === id);
                  if (found) {
                    setSelectedMarkerKey(`hsp-${found.id}`);
                    setCameraTarget({
                      lat: found.latitude,
                      lng: found.longitude,
                      zoom: 13,
                      nonce: Date.now(),
                    });
                  }
                }}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {directory.hospitals.map((h: HospitalItem) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.district})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Ambulance Type & Fleet
              </label>
              <select
                value={selectedAmb?.id || ''}
                onChange={(e) => setSelectedAmbId(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {directory.ambulances.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.ambulanceType.replace(/_/g, ' ')} · {a.operatorName} ({formatBdt(a.baseFareBdt)} + {formatBdt(a.perKmBdt)}/km)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Waiting Time Allowance
              </label>
              <select
                value={waitingHours}
                onChange={(e) => setWaitingHours(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value={0}>0 hours (Direct drop-off)</option>
                <option value={1}>1 hour waiting</option>
                <option value={2}>2 hours waiting</option>
                <option value={4}>4 hours waiting</option>
              </select>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="aspect-[16/9] lg:aspect-[4/3] w-full bg-slate-200 dark:bg-slate-800 relative">
            <img
              src="/src/assets/images/ambulance_icu_interior_1796550856419.jpg"
              alt="Modern ICU cardiac ambulance interior equipped with oxygen and ventilator support"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
            <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
              <p className="font-display text-sm font-bold">ICU, NICU & AC Oxygen Fleet</p>
              <p className="text-[11px] text-emerald-200">
                Verified GPS drivers · Clear BDT billing
              </p>
            </div>
          </div>
          <div className="p-3.5 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-2">
            <span>Active route preview</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
              {activeDistanceKm} km · ~{activeEtaMins} min
            </span>
          </div>
        </div>
      </div>

      {/* Main Map + Transparent Cost & Dispatch Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Google Maps Container */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  [
                    'ambulances',
                    showAmbulances,
                    () => setShowAmbulances((v) => !v),
                    `Ambulances (${directory.ambulances.length})`,
                    'bg-red-600 text-white border-red-600',
                  ],
                  [
                    'hospitals',
                    showHospitals,
                    () => setShowHospitals((v) => !v),
                    `Hospitals (${directory.hospitals.length})`,
                    'bg-sky-600 text-white border-sky-600',
                  ],
                  [
                    'pharmacies',
                    showPharmacies,
                    () => setShowPharmacies((v) => !v),
                    `24/7 Pharmacies (${directory.pharmacies?.length || 0})`,
                    'bg-teal-700 text-white border-teal-700',
                  ],
                  [
                    'shelters',
                    showShelters,
                    () => setShowShelters((v) => !v),
                    `Shelters (${directory.shelters.length})`,
                    'bg-emerald-600 text-white border-emerald-600',
                  ],
                ] as const
              ).map(([id, active, toggle, label, activeClasses]) => (
                <button
                  key={id}
                  type="button"
                  onClick={toggle}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? activeClasses
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              {activeDistanceKm} km · ETA ~{activeEtaMins} min
            </span>
          </div>

          <div className="w-full h-[500px] bg-slate-100 dark:bg-slate-950 relative">
            {apiKey ? (
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={{ lat: pickupPoint.lat, lng: pickupPoint.lng }}
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="w-full h-full"
              >
                <MapCameraController target={cameraTarget} />
                <RouteOverlay
                  origin={{ lat: pickupPoint.lat, lng: pickupPoint.lng }}
                  destination={{ lat: destinationPoint.lat, lng: destinationPoint.lng }}
                  onRouteSummary={handleRouteCallback}
                />

                {/* Pickup Pin */}
                <InteractivePin
                  position={{ lat: pickupPoint.lat, lng: pickupPoint.lng }}
                  title={`Pickup: ${pickupPoint.name}`}
                  background="#0f172a"
                  borderColor="#ffffff"
                  glyphColor="#ffffff"
                  glyphText="P"
                  selected={selectedMarkerKey === 'pickup'}
                  onSelect={() => setSelectedMarkerKey('pickup')}
                  onClose={() => setSelectedMarkerKey(null)}
                  infoContent={
                    <div className="space-y-1">
                      <p className="font-bold">Pickup Point</p>
                      <p>{pickupPoint.name}</p>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${pickupPoint.lat},${pickupPoint.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                      >
                        Open in Google Maps <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  }
                />

                {/* Ambulances */}
                {showAmbulances &&
                  directory.ambulances.map((amb) => {
                    const key = `amb-${amb.id}`;
                    const bg = !amb.isLiveSharing
                      ? '#64748b'
                      : amb.availability === 'AVAILABLE'
                        ? '#dc2626'
                        : '#d97706';
                    return (
                      <InteractivePin
                        key={key}
                        position={{ lat: amb.currentLat, lng: amb.currentLng }}
                        title={`${amb.code} · ${amb.ambulanceType}`}
                        background={bg}
                        borderColor="#ffffff"
                        glyphColor="#ffffff"
                        glyphText="A"
                        selected={selectedMarkerKey === key}
                        onSelect={() => {
                          setSelectedMarkerKey(key);
                          setSelectedAmbId(amb.id);
                        }}
                        onClose={() => setSelectedMarkerKey(null)}
                        infoContent={
                          <div className="space-y-1">
                            <p className="font-bold">{amb.operatorName} ({amb.code})</p>
                            <p>{amb.vehiclePlate}</p>
                            <p className="font-mono">
                              {formatBdt(amb.baseFareBdt)} + {formatBdt(amb.perKmBdt)}/km
                            </p>
                            <p>
                              GPS: {amb.isLiveSharing ? (amb.isStale ? 'Last Known (>60s)' : 'Live') : 'Paused'} · {amb.availability}
                            </p>
                          </div>
                        }
                      />
                    );
                  })}

                {/* Hospitals */}
                {showHospitals &&
                  directory.hospitals.map((h) => {
                    const key = `hsp-${h.id}`;
                    return (
                      <InteractivePin
                        key={key}
                        position={{ lat: h.latitude, lng: h.longitude }}
                        title={h.name}
                        background="#0284c7"
                        borderColor="#ffffff"
                        glyphColor="#ffffff"
                        glyphText="H"
                        selected={selectedMarkerKey === key}
                        onSelect={() => {
                          setSelectedMarkerKey(key);
                          setDestHospitalId(h.id);
                        }}
                        onClose={() => setSelectedMarkerKey(null)}
                        infoContent={
                          <div className="space-y-1.5">
                            {h.imageUrl && (
                              <img
                                src={h.imageUrl}
                                alt={h.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-24 object-cover rounded-md border border-slate-200"
                              />
                            )}
                            <p className="font-bold">{lang === 'bn' ? h.nameBn : h.name}</p>
                            <p>{h.address}</p>
                            <p className="font-mono">
                              Free Beds: {h.icuBedsFree} ICU · {h.generalBedsFree} General
                            </p>
                            <p className="font-mono">
                              ER {formatBdt(h.erFeeBdt)} · ICU {formatBdt(h.icuDailyCostBdt)}/day
                            </p>
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                            >
                              Google Maps Directions <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        }
                      />
                    );
                  })}

                {/* Shelters */}
                {showShelters &&
                  directory.shelters.map((s: ShelterItem) => {
                    const key = `shl-${s.id}`;
                    return (
                      <InteractivePin
                        key={key}
                        position={{ lat: s.latitude, lng: s.longitude }}
                        title={s.name}
                        background="#059669"
                        borderColor="#ffffff"
                        glyphColor="#ffffff"
                        glyphText="S"
                        selected={selectedMarkerKey === key}
                        onSelect={() => setSelectedMarkerKey(key)}
                        onClose={() => setSelectedMarkerKey(null)}
                        infoContent={
                          <div className="space-y-1">
                            <p className="font-bold">{lang === 'bn' ? s.nameBn : s.name}</p>
                            <p>{s.address}</p>
                            <p className="font-mono">
                              Open Spots: {s.availableSpots}/{s.capacity}
                            </p>
                            <p className="font-mono">
                              Cost: {s.costPerNightBdt === 0 ? '৳0 Free' : `${formatBdt(s.costPerNightBdt)}/night`}
                            </p>
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                            >
                              Google Maps Directions <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        }
                      />
                    );
                  })}

                {/* 24/7 Pharmacies & Oxygen */}
                {showPharmacies &&
                  (directory.pharmacies || []).map((p: PharmacyItem) => {
                    const key = `phm-${p.id}`;
                    return (
                      <InteractivePin
                        key={key}
                        position={{ lat: p.latitude, lng: p.longitude }}
                        title={p.name}
                        background="#0f766e"
                        borderColor="#ffffff"
                        glyphColor="#ffffff"
                        glyphText="Rx"
                        selected={selectedMarkerKey === key}
                        onSelect={() => setSelectedMarkerKey(key)}
                        onClose={() => setSelectedMarkerKey(null)}
                        infoContent={
                          <div className="space-y-1.5">
                            {p.imageUrl && (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-24 object-cover rounded-md border border-slate-200"
                              />
                            )}
                            <p className="font-bold">{lang === 'bn' ? p.nameBn : p.name}</p>
                            <p>{p.address}</p>
                            <p className="font-mono">
                              {p.is24Hours ? '24/7 Open' : 'Scheduled'} · {p.hasOxygenRefill ? 'Oxygen Refill' : 'Medicine'}
                            </p>
                            <p className="font-mono">Delivery: {formatBdt(p.deliveryFeeBdt)}</p>
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                            >
                              Google Maps Directions <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        }
                      />
                    );
                  })}
              </GoogleMap>
            ) : (
              <div className="w-full h-full flex items-center justify-center p-6 text-center text-xs text-slate-500">
                Google Maps API key not configured. Distance & Taka fare calculations remain active using Bangladesh coordinates.
              </div>
            )}
          </div>

          {routeNotice && (
            <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/30 border-t border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                Showing road-adjusted estimate ({fallbackDistanceKm} km) · {routeNotice}
              </span>
              <a
                href={googleMapsDirUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline whitespace-nowrap"
              >
                View route in Google Maps
              </a>
            </div>
          )}
        </div>

        {/* Right Side: Transparent Fare Breakdown & Dispatch */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#F42A41]" />
                <h2 className="font-display text-sm font-bold">
                  Transparent BDT (৳) Cost Estimate
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500">
                {selectedAmb?.code}
              </span>
            </div>

            {fareEstimate && (
              <div className="space-y-2 text-xs border-y border-slate-200 dark:border-slate-800 py-3 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Base Dispatch Fee</span>
                  <span>{formatBdt(fareEstimate.baseFareBdt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">
                    Distance ({fareEstimate.distanceKm} km × {formatBdt(selectedAmb?.perKmBdt || 0)})
                  </span>
                  <span>{formatBdt(fareEstimate.distanceCostBdt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">
                    Waiting ({fareEstimate.waitingHours} hr)
                  </span>
                  <span>{formatBdt(fareEstimate.waitingCostBdt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Oxygen / Life Support</span>
                  <span>{fareEstimate.oxygenIncluded ? 'Included' : formatBdt(fareEstimate.oxygenFeeBdt)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white">
                  <span>Estimated Total</span>
                  <span>{formatBdt(fareEstimate.totalEstimatedBdt)}</span>
                </div>
              </div>
            )}

            {selectedHospital && (
              <div className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Hospital Reference Costs ({selectedHospital.name})
                </p>
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  ER: {formatBdt(selectedHospital.erFeeBdt)} · Ward: {formatBdt(selectedHospital.wardCostBdt)}/d · Cabin: {formatBdt(selectedHospital.cabinCostBdt)}/d · ICU: {formatBdt(selectedHospital.icuDailyCostBdt)}/d
                </p>
                <p className="text-[11px] text-[#006A4E] dark:text-emerald-400 font-medium">
                  {selectedHospital.icuBedsFree} ICU beds & {selectedHospital.generalBedsFree} general beds open
                </p>
              </div>
            )}

            {/* Quick Dispatch Form */}
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Emergency Category
                  </label>
                  <select
                    value={emergencyCategory}
                    onChange={(e) =>
                      setEmergencyCategory(e.target.value as typeof emergencyCategory)
                    }
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="CARDIAC">Cardiac / Chest Pain</option>
                    <option value="TRAUMA_ACCIDENT">Road Accident / Trauma</option>
                    <option value="MATERNITY">Maternity / Delivery</option>
                    <option value="RESPIRATORY">Breathing / Oxygen</option>
                    <option value="STROKE">Stroke / Neurological</option>
                    <option value="FIRE_DISASTER">Fire / Flood Rescue</option>
                    <option value="OTHER">Other Medical Transport</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Contact Mobile
                  </label>
                  <input
                    type="tel"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>

              {dispatchErrorMsg && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{dispatchErrorMsg}</span>
                </div>
              )}

              {dispatchStatusMsg && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{dispatchStatusMsg}</span>
                </div>
              )}

              <button
                type="button"
                disabled={sendingSos || !selectedAmb}
                onClick={handleDispatchAmbulance}
                className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg bg-[#F42A41] text-white hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <Navigation className="w-4 h-4" />
                {sendingSos ? 'Dispatching SOS...' : 'Dispatch Selected Ambulance & Track Live'}
              </button>
            </div>
          </div>

          {/* Live Fleet List & Driver Consent-Gated GPS Controls */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <Ambulance className="w-4 h-4 text-[#F42A41]" />
                Verified Fleet Live Status
              </h3>
              <span className="text-[11px] text-slate-500">
                Stale &gt; 60s
              </span>
            </div>

            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {directory.ambulances.map((amb) => (
                <div
                  key={amb.id}
                  className={`p-3 rounded-lg border text-xs space-y-2 transition-colors ${
                    selectedAmb?.id === amb.id
                      ? 'border-[#006A4E] bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAmbId(amb.id);
                        setSelectedMarkerKey(`amb-${amb.id}`);
                        setCameraTarget({
                          lat: amb.currentLat,
                          lng: amb.currentLng,
                          zoom: 13,
                          nonce: Date.now(),
                        });
                      }}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {amb.operatorName} · {amb.code}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {amb.vehiclePlate} · {amb.district} · {amb.availability}
                      </p>
                    </button>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <p className="font-semibold">{formatBdt(amb.baseFareBdt)} + {formatBdt(amb.perKmBdt)}/km</p>
                      <p className={`text-[11px] ${amb.isLiveSharing && !amb.isStale ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {!amb.isLiveSharing ? 'Sharing Paused' : amb.isStale ? 'Last Known (>60s)' : 'Live GPS'}
                      </p>
                    </div>
                  </div>

                  {canControlFleetGps && (
                    <div className="flex items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleToggleDriverSharing(amb)}
                        className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                      >
                        {amb.isLiveSharing ? (
                          <>
                            <Square className="w-3 h-3 text-red-600" />
                            Stop Sharing GPS
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3 h-3 text-emerald-600" />
                            Opt-In Live GPS
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!amb.isLiveSharing}
                        onClick={() => handleSimulateMovement(amb)}
                        className="px-2.5 py-1 text-[11px] font-medium rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        <Radio className="w-3 h-3" />
                        Broadcast GPS Step
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (apiKey) {
    return (
      <APIProvider
        apiKey={apiKey}
        language={lang === 'bn' ? 'bn' : 'en'}
        region="BD"
        libraries={['marker', 'routes', 'places']}
      >
        {mapCoreContent}
      </APIProvider>
    );
  }

  return mapCoreContent;
}
