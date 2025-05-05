"use client";

import React, { useEffect, useRef } from 'react';
import type mapboxgl from 'mapbox-gl';
import { useMap } from '@/contexts/MapContext';
import { createCustomLayer } from '@/lib/map/3d/createCustomLayer';
import type { BuildingAttributes } from '@/lib/map/3d/types';
// Import the backend node type (adjust path if necessary)
import type { pNodeZT } from '../../../../common/src/ZodSchemas'; 
// Assume BuildingAttributes data is stored in constants, keyed by hospital ID
import { MAP_LAYER_IDS, MAP_LAYER_BEFORE_ID, HOSPITAL_BUILDING_ATTRIBUTES, CUSTOM_BUILDING_ZOOM_THRESHOLD } from '@/lib/constants';

// Define the CustomLayerInterface if not globally available from @types/mapbox-gl
// This might be redundant if types are correctly installed and recognized.
interface CustomLayerInterface {
    id: string;
    type: 'custom';
    renderingMode?: '2d' | '3d';
    onAdd?(map: mapboxgl.Map, gl: WebGLRenderingContext): void;
    onRemove?(map: mapboxgl.Map, gl: WebGLRenderingContext): void;
    render(gl: WebGLRenderingContext, matrix: number[]): void;
    // ... other optional methods
}

// Define props for the component
interface Custom3DLayerManagerProps {
  indoorPathNodes: pNodeZT[] | null;
}

// Update component signature to accept props
export function Custom3DLayerManager({ indoorPathNodes }: Custom3DLayerManagerProps) {
    const { map, zoom, selectedLocation } = useMap();
    // Keep track of the ID currently added to the map
    const activeLayerIdRef = useRef<string | null>(null);
    // Add ref to track current path nodes to detect changes
    const currentPathNodesRef = useRef<pNodeZT[] | null>(null);

    useEffect(() => {
        if (!map || map._removed) return;

        const defaultBuildingsLayerId = MAP_LAYER_IDS.BUILDINGS;
        const zoomThreshold = CUSTOM_BUILDING_ZOOM_THRESHOLD;
        const targetHospitalId = selectedLocation?.id;
        let targetAttributes: BuildingAttributes | undefined = undefined;
        let targetLayerId: string | null = null;

        // Determine the target layer based on selection
        if (targetHospitalId !== undefined && HOSPITAL_BUILDING_ATTRIBUTES?.[targetHospitalId]) {
            targetAttributes = HOSPITAL_BUILDING_ATTRIBUTES[targetHospitalId];
            targetLayerId = `custom-3d-${targetHospitalId}`; 
        }

        // Check if path nodes have changed
        const pathNodesChanged = JSON.stringify(currentPathNodesRef.current) !== JSON.stringify(indoorPathNodes);
        if (pathNodesChanged) {
            console.log("Path nodes changed, will force layer recreation");
            currentPathNodesRef.current = indoorPathNodes ? [...indoorPathNodes] : null;
        }

        console.log(`Update - Zoom: ${zoom.toFixed(2)}, Threshold: ${zoomThreshold}, Target ID: ${targetLayerId}, Active ID: ${activeLayerIdRef.current}, Path Changed: ${pathNodesChanged}`);

        try {
            // Ensure default layer exists
            const defaultLayer = map.getLayer(defaultBuildingsLayerId);
            if (!defaultLayer) {
                 console.warn(`Default building layer '${defaultBuildingsLayerId}' not found.`);
                 // If default layer is missing, we probably can't proceed reliably
                 return; 
            }

            // --- Logic based on Zoom --- 
            if (zoom <= zoomThreshold) {
                // ZOMMED OUT: Show default, remove custom
                
                // Ensure default is visible
                 if (map.getLayoutProperty(defaultBuildingsLayerId, 'visibility') !== 'visible') {
                    map.setLayoutProperty(defaultBuildingsLayerId, 'visibility', 'visible');
                    console.log("Simplified: Showing default buildings.");
                 }

                // Remove active custom layer if it exists
                if (activeLayerIdRef.current && map.getLayer(activeLayerIdRef.current)) {
                    console.log(`Simplified Zoom Out: Removing layer ${activeLayerIdRef.current}`);
                    map.removeLayer(activeLayerIdRef.current);
                }
                activeLayerIdRef.current = null; // Clear active ref

            } else {
                // ZOMMED IN: Hide default, manage custom

                // Ensure default is hidden
                if (map.getLayoutProperty(defaultBuildingsLayerId, 'visibility') !== 'none') {
                    map.setLayoutProperty(defaultBuildingsLayerId, 'visibility', 'none');
                    console.log("Simplified: Hiding default buildings.");
                }

                // Check if the target layer needs to change OR if path data has changed
                if (activeLayerIdRef.current !== targetLayerId || (pathNodesChanged && targetLayerId)) {
                    console.log(`Layer update needed - Target changed: ${activeLayerIdRef.current !== targetLayerId}, Path changed: ${pathNodesChanged}`);
                    
                    // Remove the old layer if it exists
                    if (activeLayerIdRef.current && map.getLayer(activeLayerIdRef.current)) {
                         console.log(`Removing old layer: ${activeLayerIdRef.current}`);
                         map.removeLayer(activeLayerIdRef.current);
                    }

                    // Add the new layer if there is one
                    if (targetLayerId && targetAttributes) {
                        console.log(`Adding new layer: ${targetLayerId} with ${indoorPathNodes?.length || 0} path nodes`);
                        // DOUBLE CHECK right before adding
                        if (!map.getLayer(targetLayerId)) {
                             // Pass indoorPathNodes as the third argument
                             const newLayer = createCustomLayer(map, targetAttributes, indoorPathNodes);
                             // Check AGAIN before adding, just in case createCustomLayer took time
                             if (!map.getLayer(newLayer.id)) { 
                                 map.addLayer(newLayer, MAP_LAYER_BEFORE_ID);
                             } else {
                                  console.warn(`Layer ${newLayer.id} existed just before addLayer call.`);
                             }
                        } else {
                            console.warn(`Layer ${targetLayerId} already exists unexpectedly.`);
                        }
                    }
                    // Update the active ref to the new target (even if it's null)
                    activeLayerIdRef.current = targetLayerId;
                }
                // else: Correct layer is already active with same path data, no change needed
            }

        } catch (error) {
            console.error("Error managing 3D layers:", error);
            // Attempt cleanup on error
            try {
                if (map.getLayer(defaultBuildingsLayerId)) map.setLayoutProperty(defaultBuildingsLayerId, 'visibility', 'visible');
                if (activeLayerIdRef.current && map.getLayer(activeLayerIdRef.current)) map.removeLayer(activeLayerIdRef.current);
            } catch (cleanupError) { /* ignore */ }
            activeLayerIdRef.current = null;
        }

    }, [map, zoom, selectedLocation, indoorPathNodes]); // Dependencies trigger update

     // Cleanup effect: Remove the active layer if the component unmounts
     useEffect(() => {
        return () => {
            if (map && !map._removed && activeLayerIdRef.current && map.getLayer(activeLayerIdRef.current)) {
                console.log("Unmount: Removing active layer", activeLayerIdRef.current);
                try {
                    map.removeLayer(activeLayerIdRef.current);
                } catch (e) { console.warn("Error removing layer on unmount:", e); }
            }
        };
    }, [map]); // Depends only on map

    return null;
} 