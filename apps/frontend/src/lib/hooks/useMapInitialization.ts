import { useState, useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';
import { initializeMap } from '@/lib/services/mapbox-service';
import { MAP_STYLE, DEFAULT_MAP_VIEW } from '@/lib/mapbox';

/**
 * Props interface for the useMapInitialization hook
 */
interface UseMapInitializationProps {
  /** Reference to the container div element */
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** Optional map configuration options */
  options?: Partial<mapboxgl.MapOptions>;
  /** Callback function triggered on zoom changes */
  onZoom?: (zoom: number) => void;
  /** Callback function triggered when map is loaded */
  onLoad?: (map: mapboxgl.Map) => void;
  /** Whether to log camera parameters on move end */
  logCameraParams?: boolean;
}

/**
 * Custom hook for initializing and managing a Mapbox map instance
 * @param props - Configuration options for map initialization
 * @returns The initialized map instance or null if not yet initialized
 */
export function useMapInitialization({
  containerRef,
  options = {},
  onZoom,
  onLoad,
  logCameraParams = false,
}: UseMapInitializationProps): mapboxgl.Map | null {
  const [mapInstance, setMapInstance] = useState<mapboxgl.Map | null>(null);
  const logCameraParamsHandlerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let map: mapboxgl.Map | null = null;

    if (containerRef.current && !mapInstance) {
      map = initializeMap(containerRef.current, {
        style: MAP_STYLE,
        center: DEFAULT_MAP_VIEW.center as [number, number],
        zoom: DEFAULT_MAP_VIEW.zoom,
        minZoom: DEFAULT_MAP_VIEW.minZoom,
        maxZoom: DEFAULT_MAP_VIEW.maxZoom,
        pitch: DEFAULT_MAP_VIEW.pitch,
        bearing: DEFAULT_MAP_VIEW.bearing,
        renderWorldCopies: false,
        ...options,
      });

      if (map) {
        setMapInstance(map);

        if (logCameraParams) {
          logCameraParamsHandlerRef.current = () => {
            if (!map) return;
            const center = map.getCenter();
            const zoom = map.getZoom();
            const pitch = map.getPitch();
            const bearing = map.getBearing();
            console.log('Map Camera Params:',
              `\n  Center: [${center.lng.toFixed(6)}, ${center.lat.toFixed(6)}]`,
              `\n  Zoom: ${zoom.toFixed(2)}`,
              `\n  Pitch: ${pitch.toFixed(2)}`,
              `\n  Bearing: ${bearing.toFixed(2)}`
            );
          };
        }

        map.on('load', () => {
          if (!map) return;
          console.log("Map loaded via hook.");
          map.resize();
          onLoad?.(map);
        });

        map.on('zoom', () => {
          if (!map) return;
          onZoom?.(map.getZoom());
        });

        if (logCameraParamsHandlerRef.current) {
          map.on('moveend', logCameraParamsHandlerRef.current);
        }
      }
    }

    return () => {
      if (map) {
        if (logCameraParamsHandlerRef.current) {
          try { map.off('moveend', logCameraParamsHandlerRef.current); } catch (e) { console.warn("Error removing listener", e); }
        }
        try { map.remove(); } catch (e) { console.warn("Error removing map", e); }
      }
      setMapInstance(null);
      console.log("Map initialization hook cleanup ran.");
    };
  }, [containerRef, onZoom, onLoad, logCameraParams]);

  return mapInstance;
} 