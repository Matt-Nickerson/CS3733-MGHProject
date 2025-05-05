"use client"

import { SidebarContainer } from "@/components/map/Layout"
import { MapProvider, useMap } from "../contexts/MapContext"
import { MapErrorBoundary } from "@/components/map/MapErrorBoundary"

import {z} from 'zod'
import {
    ChestnutBuilding, ChestnutFloorPlanConstants, FaulknerBuilding, FaulknerFloorPlanConstants,
    MainBuilding, MainFloorPlanConstants, Pat20FloorPlanConstants, Pat22FloorPlanConstants,
    Patriot20Building,
    Patriot22Building
} from "common/src/constants.ts"
import {nodeTypeSchema, nodeTypeType} from '../../../../packages/database/prisma/generated/zod/index.ts';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
import { MainMap } from "@/components/map/MainMap";
import { SidebarContent, type SidebarContentProps } from "@/components/map/SidebarContent";
import { MapElements, type MapElementsProps } from "@/components/map/MapElements";
import { EnrichedRoute } from "@/lib/services/directions.ts";
import LayoutNoFooter from "../components/LayoutNoFooter";
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/database/trpc.ts';
import {NodeTypeZod} from "common/src/ZodSchemas.ts";
import { useDirections } from '@/lib/hooks/useDirections.ts';
import { useMutation } from '@tanstack/react-query';
import type { pNodeZT } from "../../../../packages/common/src/ZodSchemas.ts"

type CustomFlyToOptions = Omit<mapboxgl.CameraOptions & mapboxgl.AnimationOptions, 'center'>;

function AppContent() {
    const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
    const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
    const [transportMode, setTransportMode] = useState('drive');

    const { isLoading, error, currentRoute, getDropOffInfo } = useDirections(
        userLocation,
        selectedHospital,
        transportMode as "drive" | "walk" | "transit"
    );

    // State for route coordinates
    const [routeLat, setRouteLat] = useState<number>(0);
    const [routeLng, setRouteLng] = useState<number>(0);
    const [routeCoordsAreReady, setRouteCoordsAreReady] = useState<boolean>(false);

    const trpc = useTRPC();

    const [newDepartment, setNewDepartment] = useState("");
    const handleDepartmentSelect = useCallback((department: string) => {
        setNewDepartment(department);
    }, []);

    const [newDriving, setNewDriving] = useState(false);
    const handleNavigationModeSelect = useCallback((Driving: boolean) => {
        setNewDriving(Driving);
    }, []);

    const [sidebarOpen, setSidebarOpen] = useState(true);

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
        getCurrentPosition,
        geoLoading,
        geoError,
        allRoutes,
        directionsLoading,
        directionsError,
        selectRoute,
    } = useAppMapData();

    // Extract coordinates from route data
    useEffect(() => {
        if (allRoutes && allRoutes.length > 0 && allRoutes[0].geometry?.coordinates?.length > 0) {
            const activeRoute = allRoutes.find(r => r.isActive) || allRoutes[0];
            const coords = activeRoute.geometry.coordinates;
            
            if (coords.length > 0) {
                const lastCoord = coords[coords.length - 1];
                const [lng, lat] = lastCoord;
                
                setRouteLng(lng);
                setRouteLat(lat);
                setRouteCoordsAreReady(true);
                console.log(`[Coordinates] Using route endpoint: [${lng}, ${lat}]`);
            }
        } else {
            setRouteCoordsAreReady(true); // Enable query for testing with default coords
        }
    }, [allRoutes]);

    const [newHospital, setNewHospital] = useState<Hospital>();
    const handleSelectHospitalFromList = useCallback((hospital: Hospital) => {
        setSelectedLocation(hospital);
        setNewHospital(hospital);
        setSelectedHospital(hospital);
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
    }, [setSelectedLocation, setNewHospital, setSelectedHospital, setPopupLocation, setAnimatingMarkerId, flyTo, contextUserLocation, mapInstance]);

    type FormHandlers = {
        destination: string
        driving: boolean
        building: Hospital | undefined
    };

    const [form, setForm] = useState<FormHandlers>({
        destination: newDepartment,
        driving: newDriving,
        building: newHospital,
    });

    useEffect(() => {
        setForm({
            destination: newDepartment,
            driving: newDriving,
            building: newHospital ?? undefined
        });
    }, [newDepartment, newDriving, newHospital]);

    // Enable query when we have all required data
    const hasValidCoords = routeCoordsAreReady;
    const queryEnabled = 
        !!form.building && 
        !!form.destination && 
        !directionsLoading &&
        hasValidCoords;
    
    const search = useQuery(
        trpc.search.getPath.queryOptions({
            buildingName: form?.building?.name ?? '',
            endDeptName: form?.destination ?? '',
            dropOffLatitude: routeLat,
            dropOffLongitude: routeLng,
            driving: form?.driving ?? false,
        },
        {
            enabled: queryEnabled,
        })
    );

    useEffect(() => {
        if (search.data && form.building?.name && routeCoordsAreReady) {
            const startPoint = {
                latitude: routeLat,
                longitude: routeLng,
                floor: 1,
                type: NodeTypeZod.enum.Intermediary,
            };

            // if driving, draw 2d path to parking lot from drop off
            if (form.driving) {
                const formattedCoords = search.data.path.toDepartment.map((node) => ({
                    latitude: node.latitude,
                    longitude: node.longitude,
                    floor: node.floor,
                    type: node.type,
                }));

                const hasValidEndLocation = routeLat !== 0 && routeLng !== 0;
                const path = [...(hasValidEndLocation ? [startPoint] : []), ...formattedCoords];

                // draw2DPath(path);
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
            const buildingInfo = getBuildingInfo(form.building?.name);

            const imageConstants = buildingInfo!.consts
            const building = {
                sceneCoords: buildingInfo!.building.sceneCoords,
                buildingCoords: buildingInfo!.building.buildingCoords,
                buildingPaths: buildingInfo!.building.buildingPaths,
                buildingMaskPath: buildingInfo!.building.buildingMaskPath,
                buildingRotation: buildingInfo!.building.buildingRotation,
                floorHeight: buildingInfo!.building.floorHeight,
                buildingMaskCoords: buildingInfo!.building.buildingMaskCoords,
                floorPlanPaths: buildingInfo!.building.floorPlanPaths,
                nodes: toDeptPath,
            };
        }
    }, [search.data, form.building?.name, form.driving, routeLat, routeLng, routeCoordsAreReady]);

    function getBuildingInfo(buildingName: string | undefined){
        if (!buildingName) return undefined;
        switch (buildingName) {
            case "Chestnut Hill Medical Center":
                return { building: ChestnutBuilding, consts: ChestnutFloorPlanConstants}
            case "20 Patriot Place":
                return { building: Patriot20Building, consts: Pat20FloorPlanConstants };
            case "22 Patriot Place":
                return { building: Patriot22Building, consts: Pat22FloorPlanConstants };
            case "Faulkner Hospital":
                return { building: FaulknerBuilding, consts: FaulknerFloorPlanConstants };
            case "Main Campus":
                return { building: MainBuilding, consts: MainFloorPlanConstants };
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

    const handleViewDirections = useCallback((hospital: Hospital) => {
        setSelectedLocation(hospital);
        setPopupLocation(null);
        setAnimatingMarkerId(null);
        setActiveTab("directions");
    }, [setSelectedLocation, setPopupLocation, setAnimatingMarkerId, setActiveTab]);

    const toggleSidebar = useCallback(() => {
        setSidebarOpen((prev: boolean) => !prev)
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

    // --- Effect to detect when search data is received ---
    useEffect(() => {
        if (search.data) {
            console.log("[useEffect search.data] Query data received:", search.data);
            console.log(`[useEffect search.data] Using Route Coords State: Lat=${routeLat}, Lng=${routeLng} for path generation`);
            console.log(`[useEffect search.data] Using Form State: Building: ${form.building?.name}, Destination: ${form.destination}, Driving: ${form.driving}`);
        }
    }, [search.data, routeLat, routeLng, form]);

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
                    />
                </LayoutNoFooter>
            </MapProvider>
        </MapErrorBoundary>
    );
}