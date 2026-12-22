import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Navigation } from 'lucide-react';
import { splitPolyline } from '../lib/geo';

interface RouteMapProps {
  pickup: [number, number];
  drop: [number, number];
  polyline: [number, number][];
  dark: boolean;
  height?: number;
  draggablePins?: boolean;
  pickMode?: 'pickup' | 'drop' | null;
  onPickupChange?: (lat: number, lng: number) => void;
  onDropChange?: (lat: number, lng: number) => void;
  showRider?: boolean;
  riderProgress?: number; // 0..1 along road polyline
  riderCoords?: [number, number] | null; // explicit partner GPS override
  showGeofence?: boolean;
  geofenceRadiusMeters?: number;
  labelPickup?: string;
  labelDrop?: string;
  compact?: boolean;
}

const CARTO_LIGHT = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const CARTO_DARK = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const OSM_FALLBACK = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI_FALLBACK = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

function createHomeIcon() {
  return L.divIcon({
    className: 'tiffin-map-icon',
    html: `<div class="tm-pin tm-home" title="Home kitchen"><span>H</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function createCampusIcon() {
  return L.divIcon({
    className: 'tiffin-map-icon',
    html: `<div class="tm-pin tm-campus" title="Campus / destination"><span>C</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function createRiderIcon() {
  return L.divIcon({
    className: 'tiffin-map-icon',
    html: `<div class="tm-rider-wrap"><span class="tm-rider-pulse"></span><span class="tm-rider-dot">🛵</span></div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

export function RouteMap({
  pickup,
  drop,
  polyline,
  dark,
  height = 290,
  draggablePins = false,
  pickMode = null,
  onPickupChange,
  onDropChange,
  showRider = false,
  riderProgress = 0,
  riderCoords = null,
  showGeofence = false,
  geofenceRadiusMeters = 250,
  labelPickup = 'Home kitchen (Pickup)',
  labelDrop = 'Campus / Workplace (Drop)',
  compact = false,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const dropMarkerRef = useRef<L.Marker | null>(null);
  const riderMarkerRef = useRef<L.Marker | null>(null);
  const travelledRef = useRef<L.Polyline | null>(null);
  const remainingRef = useRef<L.Polyline | null>(null);
  const geofenceGroupRef = useRef<L.LayerGroup | null>(null);
  const rafRef = useRef<number | null>(null);
  const currentProgressRef = useRef(riderProgress);
  const tileErrorCountRef = useRef(0);
  const [followRider, setFollowRider] = useState(false);

  const pickModeRef = useRef(pickMode);
  const onPickupRef = useRef(onPickupChange);
  const onDropRef = useRef(onDropChange);
  pickModeRef.current = pickMode;
  onPickupRef.current = onPickupChange;
  onDropRef.current = onDropChange;

  function fitRouteBounds() {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] =
      polyline.length >= 2 ? polyline : [pickup, drop];
    const bounds = L.latLngBounds(pts);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: compact ? [28, 28] : [40, 40], maxZoom: 15 });
    }
  }

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: pickup,
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: false,
    });
    mapRef.current = map;

    const attachTileFallback = (layer: L.TileLayer, tier: number) => {
      let errors = 0;
      layer.on('tileerror', () => {
        errors += 1;
        if (errors !== 3 || !mapRef.current || tileRef.current !== layer) return;
        layer.remove();
        if (tier === 1) {
          const osm = L.tileLayer(OSM_FALLBACK, {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19,
          }).addTo(mapRef.current);
          tileRef.current = osm;
          attachTileFallback(osm, 2);
        } else if (tier === 2) {
          const esri = L.tileLayer(ESRI_FALLBACK, {
            attribution: 'Tiles &copy; Esri',
            maxZoom: 18,
          }).addTo(mapRef.current);
          tileRef.current = esri;
        }
      });
    };

    const tile = L.tileLayer(dark ? CARTO_DARK : CARTO_LIGHT, {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map);
    attachTileFallback(tile, 1);
    tileRef.current = tile;

    travelledRef.current = L.polyline([], {
      color: '#fc8019',
      weight: 5,
      opacity: 0.96,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    remainingRef.current = L.polyline([], {
      color: dark ? '#8e867c' : '#9c9288',
      weight: 4,
      opacity: 0.85,
      dashArray: '7 9',
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    geofenceGroupRef.current = L.layerGroup().addTo(map);

    const pMarker = L.marker(pickup, {
      icon: createHomeIcon(),
      draggable: draggablePins,
    })
      .bindTooltip(labelPickup, { direction: 'top', offset: [0, -14] })
      .addTo(map);

    pMarker.on('dragend', () => {
      const pos = pMarker.getLatLng();
      onPickupRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });
    pickupMarkerRef.current = pMarker;

    const dMarker = L.marker(drop, {
      icon: createCampusIcon(),
      draggable: draggablePins,
    })
      .bindTooltip(labelDrop, { direction: 'top', offset: [0, -14] })
      .addTo(map);

    dMarker.on('dragend', () => {
      const pos = dMarker.getLatLng();
      onDropRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });
    dropMarkerRef.current = dMarker;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (pickModeRef.current === 'pickup') {
        onPickupRef.current?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      } else if (pickModeRef.current === 'drop') {
        onDropRef.current?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    });

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
      fitRouteBounds();
    }, 140);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    ro?.observe(el);

    return () => {
      clearTimeout(resizeTimer);
      ro?.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      pickupMarkerRef.current = null;
      dropMarkerRef.current = null;
      riderMarkerRef.current = null;
      travelledRef.current = null;
      remainingRef.current = null;
      geofenceGroupRef.current = null;
    };
  }, []);

  // Switch CARTO tiles seamlessly on theme change
  useEffect(() => {
    if (!tileRef.current) return;
    tileErrorCountRef.current = 0;
    tileRef.current.setUrl(dark ? CARTO_DARK : CARTO_LIGHT);
    if (remainingRef.current) {
      remainingRef.current.setStyle({ color: dark ? '#8e867c' : '#9c9288' });
    }
  }, [dark]);

  // Update markers & fit route bounds when pickup/drop/polyline changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    pickupMarkerRef.current?.setLatLng(pickup);
    pickupMarkerRef.current?.setTooltipContent(labelPickup);
    dropMarkerRef.current?.setLatLng(drop);
    dropMarkerRef.current?.setTooltipContent(labelDrop);

    if (polyline.length >= 2 && !showRider) {
      travelledRef.current?.setLatLngs(polyline);
      remainingRef.current?.setLatLngs([]);
    }

    if (geofenceGroupRef.current) {
      geofenceGroupRef.current.clearLayers();
      if (showGeofence) {
        L.circle(pickup, {
          radius: geofenceRadiusMeters,
          color: '#328b69',
          fillColor: '#328b69',
          fillOpacity: 0.08,
          weight: 1.5,
          dashArray: '5 5',
        }).addTo(geofenceGroupRef.current);
        L.circle(drop, {
          radius: geofenceRadiusMeters,
          color: '#fc8019',
          fillColor: '#fc8019',
          fillOpacity: 0.09,
          weight: 1.5,
          dashArray: '5 5',
        }).addTo(geofenceGroupRef.current);
      }
    }

    const boundsTimer = setTimeout(() => {
      map.invalidateSize();
      if (!followRider) fitRouteBounds();
    }, 80);

    return () => clearTimeout(boundsTimer);
  }, [pickup[0], pickup[1], drop[0], drop[1], polyline.length, showGeofence, geofenceRadiusMeters, showRider, labelPickup, labelDrop]);

  // Update draggable state dynamically
  useEffect(() => {
    if (pickupMarkerRef.current?.dragging) {
      if (draggablePins) pickupMarkerRef.current.dragging.enable();
      else pickupMarkerRef.current.dragging.disable();
    }
    if (dropMarkerRef.current?.dragging) {
      if (draggablePins) dropMarkerRef.current.dragging.enable();
      else dropMarkerRef.current.dragging.disable();
    }
  }, [draggablePins]);

  // Smoothly animate delivery partner marker along real road polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!showRider) {
      if (riderMarkerRef.current) {
        riderMarkerRef.current.remove();
        riderMarkerRef.current = null;
      }
      return;
    }

    const effectiveLine: [number, number][] =
      polyline.length >= 2 ? polyline : [pickup, drop];

    const start = currentProgressRef.current;
    const target = Math.max(0, Math.min(1, riderProgress));

    if (!riderMarkerRef.current) {
      const initial = riderCoords || splitPolyline(effectiveLine, target).current;
      riderMarkerRef.current = L.marker(initial, {
        icon: createRiderIcon(),
        zIndexOffset: 500,
      })
        .bindTooltip('Delivery partner (live)', { direction: 'top', offset: [0, -18] })
        .addTo(map);
    }

    if (riderCoords) {
      const split = splitPolyline(effectiveLine, target);
      travelledRef.current?.setLatLngs(split.travelled);
      remainingRef.current?.setLatLngs(split.remaining);
      riderMarkerRef.current.setLatLng(riderCoords);
      if (followRider) map.panTo(riderCoords, { animate: true, duration: 0.4 });
      currentProgressRef.current = target;
      return;
    }

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const startTime = performance.now();
    const duration = Math.abs(target - start) > 0.01 ? 650 : 100;

    function tick(now: number) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - t) ** 3;
      const p = start + (target - start) * eased;
      currentProgressRef.current = p;

      const { travelled, remaining, current } = splitPolyline(effectiveLine, p);
      travelledRef.current?.setLatLngs(travelled);
      remainingRef.current?.setLatLngs(remaining);
      riderMarkerRef.current?.setLatLng(current);
      if (followRider && mapRef.current) {
        mapRef.current.panTo(current, { animate: false });
      }
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    }

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [showRider, riderProgress, riderCoords?.[0], riderCoords?.[1], polyline, followRider]);

  return (
    <div className={`real-map-shell ${pickMode ? 'picking' : ''}`} style={{ height }}>
      <div ref={containerRef} className="real-map-canvas" />
      <div className="real-map-controls">
        <button
          type="button"
          className="map-ctrl-btn"
          title="Fit full route"
          onClick={() => {
            setFollowRider(false);
            fitRouteBounds();
          }}
        >
          <Crosshair size={13} />
          <span>Fit route</span>
        </button>
        {showRider && (
          <button
            type="button"
            className={`map-ctrl-btn ${followRider ? 'active' : ''}`}
            title="Follow rider marker"
            onClick={() => setFollowRider((v) => !v)}
          >
            <Navigation size={13} />
            <span>{followRider ? 'Following' : 'Follow'}</span>
          </button>
        )}
      </div>
      {pickMode && (
        <div className="map-pick-hint">
          Click map to set <b>{pickMode === 'pickup' ? 'Home pickup pin' : 'Campus drop pin'}</b>
        </div>
      )}
    </div>
  );
}
