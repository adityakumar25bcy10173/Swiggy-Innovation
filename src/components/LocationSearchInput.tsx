import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search } from 'lucide-react';
import { geocodeAddress } from '../api';
import type { PlaceSuggestion } from '../types';

interface Props {
  label: string;
  value: string;
  placeholder: string;
  required?: boolean;
  presets: PlaceSuggestion[];
  biasLat?: number;
  biasLng?: number;
  onChange: (value: string) => void;
  onSelectPlace: (place: PlaceSuggestion) => void;
}

export function LocationSearchInput({
  label,
  value,
  placeholder,
  required = true,
  presets,
  biasLat = 12.9716,
  biasLng = 77.5946,
  onChange,
  onSelectPlace,
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setResults(presets.slice(0, 5));
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await geocodeAddress(trimmed, biasLat, biasLng);
        setResults(res.results.length ? res.results : presets.slice(0, 4));
      } catch {
        setResults(
          presets.filter((p) => p.label.toLowerCase().includes(trimmed.toLowerCase())).slice(0, 5)
        );
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [value, open, presets, biasLat, biasLng]);

  function handlePick(place: PlaceSuggestion) {
    skipNextFetchRef.current = true;
    onSelectPlace(place);
    setOpen(false);
  }

  return (
    <div className="field autocomplete-field" ref={containerRef}>
      <span>
        {label}
        {required ? ' *' : ''}
      </span>
      <div className="autocomplete-input-wrap">
        <Search size={13} className="autocomplete-icon" />
        <input
          required={required}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
        />
        {loading && <Loader2 size={13} className="autocomplete-spin" />}
      </div>
      {open && results.length > 0 && (
        <ul className="autocomplete-list" role="listbox">
          {results.map((item) => (
            <li key={`${item.name}-${item.lat}-${item.lng}`}>
              <button type="button" onClick={() => handlePick(item)}>
                <MapPin size={13} />
                <div>
                  <b>{item.name}</b>
                  <small>{item.label}</small>
                </div>
                <em className="source-pill">{item.source === 'photon' ? 'LIVE' : 'PIN'}</em>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
