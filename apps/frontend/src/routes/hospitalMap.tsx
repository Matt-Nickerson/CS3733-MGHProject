import React from 'react';
import { MapProvider } from '@/contexts/MapContext';
import { MainMap } from '@/components/map/MainMap';
import 'mapbox-gl/dist/mapbox-gl.css';

export default function HospitalMap() {
  return (
    <div className="h-screen w-full relative">
      <MapProvider>
        <MainMap />
      </MapProvider>
    </div>
  );
} 