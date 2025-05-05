"use client"

import { useState, useCallback, useRef, useEffect } from "react"
import { SidebarContainer } from "@/components/map/Layout"
import { MapProvider, useMap } from "../contexts/MapContext"
import { MapErrorBoundary } from "@/components/map/MapErrorBoundary"
import type { Hospital } from "@/types/hospital"
import {
  LAYOUT_DIMENSIONS,
  DEFAULT_FLY_TO_OPTIONS,
  HOSPITAL_SPECIFIC_VIEWS,
  Z_INDEX,
} from "@/lib/constants";
'use client';
import {z} from 'zod'
import {
    ChestnutBuilding,
    MainBuilding,
    Patriot20Building,
    Patriot22Building
} from "common/src/constants.ts"
import {nodeTypeSchema, nodeTypeType} from '../../../../packages/database/prisma/generated/zod/index.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SidebarContainer } from '@/components/map/Layout';
import { MapProvider, useMap } from '../contexts/MapContext';
import { MapErrorBoundary } from '@/components/map/MapErrorBoundary';
import {Hospital, TransportMode} from '@/types/hospital';
import {
    DEFAULT_FLY_TO_OPTIONS,
    HOSPITAL_SPECIFIC_VIEWS,
    LAYOUT_DIMENSIONS,
    Z_INDEX,
} from '@/lib/constants';
import type { CameraOptions } from 'mapbox-gl';
import mapboxgl from 'mapbox-gl';
import { AlertTriangle, CheckCircle, Info } from 'lucide-react';
import { RouteLayerManager } from '@/components/map/RouteLayerManager';
import { useAppMapData } from '@/lib/hooks/useAppMapData';
import { calculateBearing } from '@/lib/utils';
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { MainMap } from "@/components/map/MainMap";
import { SidebarContent, type SidebarContentProps } from "@/components/map/SidebarContent";
import { MapElements, type MapElementsProps } from "@/components/map/MapElements";
import { EnrichedRoute } from "@/lib/services/directions.ts";
import LayoutNoFooter from "../components/LayoutNoFooter";
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { MainMap } from '@/components/map/MainMap';
import { SidebarContent, type SidebarContentProps } from '@/components/map/SidebarContent';
import { MapElements, type MapElementsProps } from '@/components/map/MapElements';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/database/trpc.ts';
import {NodeTypeZod} from "common/src/ZodSchemas.ts";
import {EnrichedRoute} from "@/lib/services/directions.ts";
import { useDirections } from '@/lib/hooks/useDirections.ts';
import LayoutNoFooter from '@/components/LayoutNoFooter.tsx';
import { useMutation } from '@tanstack/react-query';

const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
const [transportMode, setTransportMode] = useState('drive');

const { isLoading, error, currentRoute, getDropOffInfo } = useDirections(
    userLocation,
    selectedHospital,
    transportMode as "drive" | "walk" | "transit"
);

const dropOffInfo = getDropOffInfo();
const [lng, lat] = dropOffInfo.coordinates!


type CustomFlyToOptions = Omit<mapboxgl.CameraOptions & mapboxgl.AnimationOptions, 'center'>;

function AppContent() {
    const trpc = useTRPC();

const [newDepartment, setNewDepartment] = useState("");
    const handleDepartmentSelect = useCallback((department: string) => {
    console.log("Department selected in AppContent:", department);
    setNewDepartment(department);
  }, []);

  const [newDriving, setNewDriving] = useState(false);
  const handleNavigationModeSelect = useCallback((Driving: boolean) => {
    console.log("Was driving selected: ", Driving);
     setNewDriving(Driving);
  }, []);

  const [sidebarOpen, setSidebarOpen] = useState(true)

    const {
        map: mapInstance,
        selectedLocation,
        setSelectedLocation,
        popupLocation,
        setPopupLocation,
        flyTo,
        setAnimatingMarkerId,
        activeTab,
        setActiveTab,
        userLocation: contextUserLocation,
    } = useMap();

    const {
        hospitalsLoading,
        hospitalsError,
        processedHospitals,
        userLocation,
        getCurrentPosition,
        geoLoading,
        geoError,
        allRoutes,
        currentRoute,
        directionsLoading,
        directionsError,
        selectRoute,
    } = useAppMapData();

    const search = useQuery(
        trpc.search.getPath.queryOptions({
            buildingName: form?.building ?? '',
            endDeptName: form?.destination ?? '',
            dropOffLatitude: lat ?? 0,
            dropOffLongitude: lng ?? 0,
            driving: form?.driving ?? false,
        })
    );

    useEffect(() => {
        if (search.data) {
            const startPoint = {
                latitude: lat,
                longitude: lng,
                floor: 1,
                type: NodeTypeZod.enum.Intermediary
            };

            // if driving, draw 2d path to parking lot from drop off
            if (form.driving) {
                const formattedCoords = search.data.path.toDepartment.map((node) => ({
                    latitude: node.latitude,
                    longitude: node.longitude,
                    floor: node.floor,
                    type: node.type,
                }));

                const hasValidEndLocation = lat !== 0 && lng !== 0;
                const path = [...(hasValidEndLocation ? [startPoint] : []), ...formattedCoords];

                draw2DPath(path);
            }

            // create path to send to renderer to make 3d path to department
            const toDeptPath = search.data.path.toDepartment.map((node) => ({
                latitude: node.latitude,
                longitude: node.longitude,
                floor: node.floor,
                type: node.type,
            }));

            // if not driving, add the start location to the start of the array
            if (!form.driving) {
                toDeptPath.unshift(startPoint);
            }

            // get file paths
            const buildingInfo = getBuildingInfo(form.building)
            const building = {
                sceneCoords: buildingInfo.sceneCoords,
                buildingCoords: buildingInfo.buildingCoords,
                buildingPaths: buildingInfo.buildingPaths,
                buildingMaskPath: buildingInfo.buildingMaskPath,
                buildingRotation: buildingInfo.buildingRotation,
                floorHeight: buildingInfo.floorHeight,
                buildingMaskCoords: buildingInfo.buildingMaskCoords,
                floorPlanPaths: buildingInfo.floorPlanPaths,
                nodes: toDeptPath,
            };

            const map: Map = new mapboxgl.Map({
                container: mapContainer.current as HTMLDivElement,
                style: "mapbox://styles/mapbox/light-v11",
                center: building.buildingCoords,
                zoom: 18,
                pitch: 55,
                antialias: true,
            });
        }
    }, [search.data]);

    function getBuildingInfo(buildingName: string){
        switch (buildingName) {
            case "Chestnut Hill Medical Center":
                return ChestnutBuilding
            case "20 Patriot Place":
                return Patriot20Building
            case "22 Patriot Place":
                return Patriot22Building
            case "Faulkner Hospital":
                return
            case "Main Campus":
                return MainBuilding
        }
    }

    const locationToastShownRef = useRef(false);
  const prevGeoLoadingRef = useRef<boolean>(geoLoading); // Ref to track previous geoLoading state

    useEffect(() => {
        // Condition to only show toast when geolocation finishes successfully
    const justFinishedGeolocating = !geoLoading && prevGeoLoadingRef.current;

    if (justFinishedGeolocating && userLocation && !locationToastShownRef.current) {
       toast.success("Your location has been updated.", {
         icon: <CheckCircle className="h-4 w-4" />,
       });
       locationToastShownRef.current = true;
    }
    if (!userLocation) {
        locationToastShownRef.current = false;
    }

    // Update previous geoLoading state *after* checking the condition
    prevGeoLoadingRef.current = geoLoading;

    // Dependency array includes userLocation and geoLoading
    }, [geoLoading, userLocation]);

    useEffect(() => {
        if (geoError) {
            toast.error(geoError, {
                icon: <AlertTriangle className="h-4 w-4" />,
            });
            locationToastShownRef.current = false;
        }
    }, [geoError]);

  useEffect(() => {
    if (activeTab === 'directions' && !selectedLocation) {
      toast.info("Please select a hospital from the list or map to view directions.", {
        icon: <Info className="h-4 w-4" />,
      });
    }
  }, [activeTab, selectedLocation]);

  const [newHospital, setNewHospital] = useState<Hospital>();
  const handleSelectHospitalFromList = useCallback((hospital: Hospital) => {
    setSelectedLocation(hospital);
    setNewHospital(hospital);
    setPopupLocation(null);
    setAnimatingMarkerId(hospital.id);
    if (hospital.coordinates) {
        const specificView = HOSPITAL_SPECIFIC_VIEWS[hospital.id] || {};

        const targetCenter = specificView.coordinates || hospital.coordinates;

        let flyToOptions: CustomFlyToOptions & Pick<CameraOptions, 'zoom' | 'pitch' | 'bearing'> = {
          speed: DEFAULT_FLY_TO_OPTIONS.speed,
          curve: DEFAULT_FLY_TO_OPTIONS.curve,
          zoom: specificView.zoom ?? DEFAULT_FLY_TO_OPTIONS.zoom,
          pitch: specificView.pitch ?? DEFAULT_FLY_TO_OPTIONS.pitch,
          bearing: specificView.bearing ?? mapInstance?.getBearing() ?? 0,
        };

        if (specificView.bearing === undefined && contextUserLocation) {
            try {
            flyToOptions.bearing = calculateBearing(contextUserLocation, targetCenter as [number, number]);
            } catch (error) {
              console.error("Error calculating bearing:", error);
            }
          }

        flyTo(targetCenter as [number, number], flyToOptions.zoom, flyToOptions, hospital.id);
    }
  }, [setSelectedLocation, setPopupLocation, setAnimatingMarkerId, flyTo, contextUserLocation, mapInstance]);

  type FormHandlers = {
    destination: string
    driving: boolean
    building: Hospital | null
  };

  const [form, setForm] = useState<FormHandlers>({
    destination: newDepartment,
    driving: newDriving,
    building: newHospital,
  });

  useEffect(() => {
    console.log("Updating form with:", newDepartment, newDriving, newHospital?.name);
    setForm({
      destination: newDepartment,
      driving: newDriving,
      building: newHospital ?? null,
    });
  }, [newDepartment, newDriving, newHospital]);
  console.log(form?.destination, form?.driving, form?.building?.name, "Matt Test");




  const handleViewDirections = useCallback((hospital: Hospital) => {
    setSelectedLocation(hospital);
    setPopupLocation(null);
    setAnimatingMarkerId(null);
    setActiveTab("directions");
  }, [setSelectedLocation, setPopupLocation, setAnimatingMarkerId, setActiveTab]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev)
    // setTimeout(() => {
    //   mapInstance?.resize()
    // }, LAYOUT_DIMENSIONS.SIDEBAR_TRANSITION_MS)
  }, [mapInstance])

  const sidebarProps: SidebarContentProps = {
    getCurrentPosition, geoLoading, geoError, activeTab, setActiveTab,
    processedHospitals, selectedLocation, allRoutes, directionsLoading,
    directionsError, hospitalsLoading, hospitalsError, handleViewDirections,
    handleSelectHospitalFromList, selectRoute,
    onDepartmentSelect: handleDepartmentSelect,
    onDrivingSelect: handleNavigationModeSelect,
  };

    const mapElementsProps: MapElementsProps = {
        mapInstance,
        hospitalsLoading,
        processedHospitals,
        popupLocation,
        currentRoute,
        handleViewDirections,
        userLocation,
        getCurrentPosition,
        geoLoading,
    };

    return (
        <div className="relative min-h-screen overflow-hidden">
            <div className="relative  h-[calc(100vh-0px)]">
                <SidebarContainer isOpen={sidebarOpen} onToggleSidebar={toggleSidebar}>
                    <SidebarContent {...sidebarProps} />
                </SidebarContainer>
                <div
                    className="absolute top-0 bottom-0 left-0 right-0 h-full"
                    style={{ zIndex: Z_INDEX.map }}
                >
                    <MainMap />
                    <RouteLayerManager routes={allRoutes} onSelectRoute={selectRoute} />
                    <MapElements {...mapElementsProps} />
                </div>
            </div>
        </div>
    );
}

export default function App() {
    return (
        <MapErrorBoundary fallback={<p>Map failed to load. Please refresh.</p>}>
            <MapProvider>
                <LayoutNoFooter>
            <AppContent />
                <Toaster
                    position="top-center"
                    richColors
                    closeButton
                    toastOptions={{
                        style: { marginTop: `${LAYOUT_DIMENSIONS.HEADER_HEIGHT + 8}px` },
                    }}
                /></LayoutNoFooter>
            </MapProvider>
        </MapErrorBoundary>
    );
}