import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search, LocateFixed, MapPin, Loader2 } from 'lucide-react';

/**
 * Interactive OpenStreetMap + Leaflet Location Picker
 * Supports:
 * - Address / Landmark search suggestions (India-scoped Nominatim proxy)
 * - "Use Current GPS" one-tap browser geolocation
 * - Click-anywhere & draggable map pin with automatic reverse geocoding
 */
const LocationPickerMap = ({
  latitude = 28.6139,
  longitude = 77.2090,
  onLocationSelect,
  heightClass = 'h-52',
  placeholder = 'Search area, street, building, or landmark...',
}) => {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const onSelectRef = useRef(onLocationSelect);

  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [pinCoords, setPinCoords] = useState({
    lat: Number(latitude) || 28.6139,
    lng: Number(longitude) || 77.2090,
  });

  useEffect(() => {
    onSelectRef.current = onLocationSelect;
  }, [onLocationSelect]);

  // Reverse-geocode lat/lng via backend Nominatim proxy and notify parent
  const resolveCoordinates = async (lat, lng) => {
    setPinCoords({ lat, lng });
    setResolvingAddress(true);
    try {
      const res = await fetch(`/api/delivery/geocode/reverse?lat=${lat}&lng=${lng}`);
      const json = await res.json();
      if (json.success && json.data) {
        onSelectRef.current?.({
          ...json.data,
          latitude: lat,
          longitude: lng,
        });
      } else {
        onSelectRef.current?.({ latitude: lat, longitude: lng });
      }
    } catch (err) {
      console.error('Reverse geocode failed:', err);
      onSelectRef.current?.({ latitude: lat, longitude: lng });
    } finally {
      setResolvingAddress(false);
    }
  };

  // Initialize Leaflet map once on mount
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialLat = Number(latitude) || 28.6139;
    const initialLng = Number(longitude) || 77.2090;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 15,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    // Custom high-contrast pin icon (avoids broken default PNG assets in bundled builds)
    const pinIcon = L.divIcon({
      className: 'crunch-custom-map-pin',
      html: `
        <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;width:34px;height:34px;border-radius:9999px;background:rgba(220,38,38,0.22);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></span>
          <div style="width:26px;height:26px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#DC2626;border:3px solid #FFFFFF;box-shadow:0 6px 14px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
            <div style="width:8px;height:8px;border-radius:9999px;background:#F59E0B;transform:rotate(45deg);"></div>
          </div>
        </div>
      `,
      iconSize: [36, 36],
      iconAnchor: [18, 34],
    });

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      map.panTo(pos);
      resolveCoordinates(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });

    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      map.panTo([lat, lng]);
      resolveCoordinates(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    // Ensure tiles render accurately inside animated modals / bottom drawers
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 250);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Keep map centered if parent updates coordinates externally
  useEffect(() => {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (
      Math.abs(lat - pinCoords.lat) > 0.0001 ||
      Math.abs(lng - pinCoords.lng) > 0.0001
    ) {
      setPinCoords({ lat, lng });
      if (markerRef.current && mapInstanceRef.current) {
        markerRef.current.setLatLng([lat, lng]);
        mapInstanceRef.current.setView([lat, lng], 16);
      }
    }
  }, [latitude, longitude]);

  // Debounced search query
  useEffect(() => {
    const query = searchText.trim();
    if (query.length < 3) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/delivery/geocode/search?q=${encodeURIComponent(query)}`);
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setSuggestions(json.data);
        }
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setSearching(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [searchText]);

  // Select a search suggestion
  const handleSelectSuggestion = (place) => {
    setSuggestions([]);
    setSearchText(place.address || place.displayName);
    setGpsError('');
    const lat = Number(place.latitude);
    const lng = Number(place.longitude);
    setPinCoords({ lat, lng });

    if (markerRef.current && mapInstanceRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      mapInstanceRef.current.flyTo([lat, lng], 16, { duration: 0.6 });
    }

    onSelectRef.current?.(place);
  };

  // Detect live GPS location
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('GPS is not supported by your browser. Please search or tap on the map.');
      return;
    }

    setLocating(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));

        if (markerRef.current && mapInstanceRef.current) {
          markerRef.current.setLatLng([lat, lng]);
          mapInstanceRef.current.flyTo([lat, lng], 17, { duration: 0.7 });
        }

        setLocating(false);
        resolveCoordinates(lat, lng);
      },
      (err) => {
        setLocating(false);
        if (err.code === 1) {
          setGpsError('Location permission denied. Tap anywhere on the map or search above.');
        } else {
          setGpsError('Could not detect GPS signal. Please drag the pin on the map.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  return (
    <div className="space-y-2">
      {/* Search + Use GPS Row */}
      <div className="flex gap-1.5 relative">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={placeholder}
            className="w-full pl-8 pr-7 py-2 text-xs bg-white border border-amber-300/70 rounded-xl focus:outline-none focus:border-amber-500 font-medium text-slate-800"
          />
          {searching && (
            <Loader2 className="w-3.5 h-3.5 text-amber-600 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
          )}

          {/* Autocomplete Dropdown */}
          {suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-[1000] max-h-48 overflow-y-auto divide-y divide-slate-100">
              {suggestions.map((place, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectSuggestion(place)}
                  className="w-full text-left px-3 py-2 hover:bg-amber-50 transition-colors flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-brand-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-800 truncate">
                      {place.address || place.city}
                    </div>
                    <div className="text-[10px] text-slate-500 line-clamp-1">
                      {place.displayName}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 shadow-xs transition-all active:scale-95 disabled:opacity-60"
          title="Detect my current GPS location"
        >
          {locating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <LocateFixed className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">{locating ? 'Locating...' : 'Use GPS'}</span>
          <span className="sm:hidden">{locating ? '...' : 'GPS'}</span>
        </button>
      </div>

      {gpsError && (
        <p className="text-[10px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
          {gpsError}
        </p>
      )}

      {/* Interactive Map Canvas */}
      <div className="relative rounded-2xl overflow-hidden border border-amber-300/70 shadow-sm bg-slate-100">
        <div ref={mapContainerRef} className={`w-full ${heightClass} z-0`} />

        {/* Floating Helper Pill */}
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between pointer-events-none z-[400]">
          <span className="px-2.5 py-1 rounded-lg bg-slate-950/80 backdrop-blur-xs text-[9px] font-bold text-white shadow-md flex items-center gap-1.5">
            {resolvingAddress ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-amber-400" />
                <span>Detecting street & pincode...</span>
              </>
            ) : (
              <>
                <MapPin className="w-3 h-3 text-amber-400" />
                <span>Tap map or drag pin to exact doorstep</span>
              </>
            )}
          </span>

          <span className="px-2 py-0.5 rounded-md bg-white/90 text-[9px] font-mono font-bold text-slate-700 shadow-xs">
            {pinCoords.lat.toFixed(4)}, {pinCoords.lng.toFixed(4)}
          </span>
        </div>
      </div>
    </div>
  );
};

export default LocationPickerMap;
